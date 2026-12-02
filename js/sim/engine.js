// Детерминированная продольная модель драг-заезда. Тик 60 Гц, чистая логика без DOM.
// Все числа берутся из конфига машины (см. js/data/cars.js) — хардкода в логике нет.

export const DT = 1 / 60;
export const RHO = 1.2;          // плотность воздуха кг/м³
export const G = 9.81;
export const DRIVELINE_EFF = 0.88;
export const AWD_LOSS = 0.94;    // потери в полноприводной трансмиссии
export const ROLL_RES = 0.014;
export const IDLE_RPM = 2200;   // ниже — сцепление проскальзывает, мотор не глохнет

// Характерные веса переноса массы при старте для разных приводов
const TRACTION_FACTOR = { RWD: 1.16, AWD: 1.28, FWD: 0.74 };

export const SHIFT_ZONE = { start: 0.82, end: 0.96 };   // окно perfect shift в долях отсечки
export const LAUNCH_ZONE = { start: 0.50, end: 0.84 };

const torqueCache = new Map();

/** Форма кривой момента в долях от пика (1 в зоне peakRpm, провал к отсечке) */
function torqueShapeAt(car, rpm) {
  const x = Math.min(Math.max(rpm, 700), car.redline * 1.03);
  const span = Math.max(1, car.redline - car.peakRpm);
  const norm = (x - car.peakRpm) / span;
  return Math.max(0.34, 1 - car.torqueShape * norm * norm);
}

/**
 * Пиковый момент калибруется так, чтобы максимум мощности совпал с powerHp из конфига.
 * Иначе при P/ω на низких оборотах получается физически невозможный момент.
 */
function peakTorque(car) {
  const key = `${car.id}:${car.powerHp}:${car.redline}:${car.peakRpm}:${car.torqueShape}`;
  const hit = torqueCache.get(key);
  if (hit) return hit;
  let best = 0;
  for (let rpm = 700; rpm <= car.redline; rpm += 50) {
    const p = torqueShapeAt(car, rpm) * ((rpm * 2 * Math.PI) / 60);
    if (p > best) best = p;
  }
  const t = (car.powerHp * 745.7) / best;
  torqueCache.set(key, t);
  return t;
}

/** Мощность (Вт) на оборотах */
export function powerW(car, rpm) {
  return torqueNm(car, rpm) * ((Math.max(rpm, 700) * 2 * Math.PI) / 60);
}

/** Крутящий момент (Н·м) на оборотах */
export function torqueNm(car, rpm) {
  return peakTorque(car) * torqueShapeAt(car, rpm);
}

export function rpmFromSpeed(v, gearRatio, finalDrive, wheelR) {
  return (v / (wheelR * 2 * Math.PI)) * gearRatio * finalDrive * 60;
}

export function speedMaxForGear(car, gear) {
  const ratio = car.gears[gear] * car.finalDrive;
  return (car.redline / 60) * (car.wheelR * 2 * Math.PI) / ratio;
}

/**
 * Состояние заезда.
 * @param car  конфиг машины (с уже применёнными апгрейдами: powerHp, mass, gripMu, gears)
 * @param opts { distance, launchQuality, driver, modifiers }
 */
export class DragSim {
  constructor(car, opts = {}) {
    this.car = car;
    this.distance = opts.distance ?? 402;
    this.driver = opts.driver ?? null;      // null = управляет игрок
    this.modifiers = opts.modifiers ?? {};
    this.reset(opts.launchQuality ?? 1);
  }

  reset(launchQuality = 1) {
    const c = this.car;
    this.t = 0;
    this.x = 0;
    this.v = 0;
    this.gear = 0;
    this.rpm = 900;
    this.finished = false;
    this.finishTime = null;
    this.topSpeed = 0;
    this.wheelspin = 0;
    this.shiftLock = 0;        // блокировка переключения, сек
    this.bogTimer = 0;         // провал после раннего переключения
    this.launchTimer = 0;
    this.nitroLeft = this.modifiers.nitroSeconds ?? 2.2;
    this.nitroMax = this.nitroLeft;          // полный баллон
    this.nitroRegen = 0.06;                  // медленная подпитка, %/с
    this.nitroActive = 0;
    this.launchQuality = launchQuality;
    this.shifts = [];          // {quality, t}
    this.perfectShifts = 0;
    this.badShifts = 0;
    this.rpmHistory = [];
    if (launchQuality >= 0.999) this.launchTimer = 1.15 * (this.modifiers.launchBonusMul ?? 1);
    else if (launchQuality <= 0.01) this.launchTimer = -0.45; // штраф за фальстарт
  }

  get gearRatio() {
    return this.car.gears[this.gear] * this.car.finalDrive;
  }

  get rpmNorm() {
    return Math.min(1, Math.max(0, (this.rpm - 900) / (this.car.redline - 900)));
  }

  get speedKmh() {
    return this.v * 3.6;
  }

  get distToFinish() {
    return Math.max(0, this.distance - this.x);
  }

  /** Профиль зелёной зоны для текущей передачи (шире при бонусах карьеры) */
  get shiftZone() {
    const widen = this.modifiers.shiftZoneMul ?? 1;
    const mid = (SHIFT_ZONE.start + SHIFT_ZONE.end) / 2;
    const half = ((SHIFT_ZONE.end - SHIFT_ZONE.start) / 2) * widen;
    return { start: mid - half, end: mid + half };
  }

  shift() {
    const c = this.car;
    if (this.shiftLock > 0 || this.gear >= c.gears.length - 1) return null;
    const z = this.shiftZone;
    const n = this.rpmNorm;
    let quality;
    if (n >= z.start && n <= z.end) quality = 'perfect';
    else if (n > z.end && n < 1.02) quality = 'late';
    else if (n >= z.start - 0.12) quality = 'good';
    else quality = 'early';

    this.gear += 1;
    this.shiftLock = (this.modifiers.shiftTimeMul ?? 1) * (
      quality === 'early' ? 0.34 : quality === 'late' ? 0.26 : 0.18
    );
    if (quality === 'early') this.bogTimer = 0.45;
    if (quality === 'perfect') this.perfectShifts += 1;
    if (quality === 'early' || quality === 'late') this.badShifts += 1;
    this.shifts.push({ quality, t: this.t, gear: this.gear });
    return quality;
  }

  /**
   * Понижение передачи. Смысл: если рано переключился вверх (двигатель «упал»),
   * понижение возвращает обороты в тягу. Если понижать на высоких оборотах —
   * двигатель уходит в перекрут: тяга пропадает, время теряется.
   */
  downshift() {
    const c = this.car;
    if (this.shiftLock > 0 || this.gear <= 0) return null;
    const n = this.rpmNorm;
    const over = n > 0.82;                       // понижение «в отсечку»
    this.gear -= 1;
    this.shiftLock = (this.modifiers.shiftTimeMul ?? 1) * (over ? 0.30 : 0.13);
    if (over) { this.bogTimer = 0.34; this.badShifts += 1; }
    else { this.perfectShifts += 0; }
    this.shifts.push({ quality: over ? 'over' : 'down', t: this.t, gear: this.gear });
    return over ? 'over' : 'down';
  }

  fireNitro() {
    // баллон не «выливался» одним нажатием: короткий импульс, а не весь заряд
    if (this.nitroLeft <= 0.85 || this.nitroActive > 0) return false;
    this.nitroActive = Math.min(1.15, this.nitroLeft);
    return true;
  }

  /** Один тик. input = {shift, nitro} — для игрока; null = автопилот. */
  step(input) {
    const c = this.car;
    const dt = DT;
    if (this.finished) {
      // за финишем — накатом: тяги нет, только сопротивление воздуха и качение
      const drag0 = 0.5 * RHO * c.cd * c.area * this.v * this.v;
      const roll0 = ROLL_RES * c.mass * G;
      this.v = Math.max(0, this.v + ((-drag0 - roll0) / c.mass) * dt);
      this.x += this.v * dt;
      this.t += dt;
      this.rpm = Math.max(IDLE_RPM, this.rpm * 0.994);
      this.wheelspin = Math.max(0, this.wheelspin - dt * 2);
      return { powerHp: 0 };
    }
    const drive = c.drive;

    // --- автопилот (ИИ-соперник) ---
    if (this.driver) {
      const z = this.shiftZone;
      const aim = z.end - (1 - this.driver.accuracy) * 0.18;
      const rpmN = this.rpmNorm;
      const wantsShift = rpmN >= aim || (rpmN > z.start && this.driver.earlyShift < (1 - this.driver.accuracy));
      if (wantsShift && this.shiftLock <= 0) {
        // промахи профиля водителя
        const roll = Math.random();
        if (roll > this.driver.accuracy * 1.02) {
          this.shift();
          // искусственно ухудшаем результат промаха
          if (this.shifts.length) this.shifts[this.shifts.length - 1].quality = 'good';
        } else {
          this.shift();
        }
      }
      if (this.t > 1.1 && this.nitroLeft >= 1.2 && this.nitroActive <= 0 && Math.random() < 0.5) this.fireNitro();
    } else if (input) {
      if (input.shift) this.shift();
      if (input.nitro) this.fireNitro();
    }

    if (this.shiftLock > 0) this.shiftLock -= dt;
    if (this.bogTimer > 0) this.bogTimer -= dt;

    // --- обороты ---
    const freeRpm = rpmFromSpeed(this.v, this.gearRatio, 1, c.wheelR);
    const launchSlipping = this.launchTimer > 0.35;
    let rpm = launchSlipping ? Math.max(freeRpm, this.rpm) : freeRpm;
    // сцепление не даёт мотору заглохнуть: ниже 2200 об/мин работает проскальзывание
    let clutchSlip = 1;
    if (rpm < IDLE_RPM && this.v > 0.3) {
      rpm = IDLE_RPM;
      clutchSlip = 0.82;
    }

    // нитро
    let nitroMul = 1;
    if (this.nitroActive > 0) {
      this.nitroActive -= dt;
      this.nitroLeft -= dt;
      nitroMul = this.modifiers.nitroMul ?? 1.28;
      rpm = Math.min(c.redline * 1.02, rpm * 1.02);
    } else if (this.nitroLeft < this.nitroMax) {
      // медленная подпитка баллона между впрысками
      this.nitroLeft = Math.min(this.nitroMax, this.nitroLeft + this.nitroRegen * dt);
    }
    this.rpm = Math.min(rpm, c.redline * 1.03);

    // --- тяга ---
    const torque = torqueNm(c, this.rpm) * nitroMul;
    let force = (torque * this.gearRatio * DRIVELINE_EFF * clutchSlip) / c.wheelR;
    if (drive === 'AWD') force *= AWD_LOSS;
    if (this.bogTimer > 0) force *= 0.78;

    // --- предел сцепления ---
    const tf = TRACTION_FACTOR[drive] ?? 1;
    const fMax = c.gripMu * c.mass * G * tf;
    if (force > fMax) {
      this.wheelspin = Math.min(1, this.wheelspin + dt * 4);
      force = fMax * (1 - 0.18 * this.wheelspin);
    } else {
      this.wheelspin = Math.max(0, this.wheelspin - dt * 3);
    }

    // --- сопротивление ---
    const drag = 0.5 * RHO * c.cd * c.area * this.v * this.v;
    const roll = ROLL_RES * c.mass * G;
    const accel = (force - drag - roll) / c.mass;

    this.v = Math.max(0, this.v + accel * dt);
    this.topSpeed = Math.max(this.topSpeed, this.v);
    this.x += this.v * dt;
    this.t += dt;
    if (this.launchTimer > 0) this.launchTimer -= dt;

    const powerHp = (force * this.v) / 745.7;

    if (!this.finished && this.x >= this.distance) {
      this.finished = true;
      // линейная интерполяция момента финиша для честного сравнения
      const overshoot = this.x - this.distance;
      this.finishTime = this.t - overshoot / Math.max(this.v, 0.001);
    }
    return { powerHp };
  }
}

/** Полный прогон без рендера (Test Run, ИИ-соперник, балансировка) */
export function simulateRace(car, { distance = 402, driver = null, launchQuality = 1, modifiers = {} } = {}) {
  const sim = new DragSim(car, { distance, driver, launchQuality, modifiers });
  const d = driver ?? { accuracy: 1, earlyShift: 0 };
  sim.driver = d;
  let guard = 0;
  while (!sim.finished && guard < 60 * 40) {
    sim.step(null);
    guard++;
  }
  return {
    time: sim.finishTime ?? 99,
    topSpeedKmh: sim.topSpeed * 3.6,
    perfectShifts: sim.perfectShifts,
    badShifts: sim.badShifts,
  };
}
