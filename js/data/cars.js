// Автопарк. Поле proto — реальный прототип, только для разработки (в игре НЕ показывается).
// Все имена, эмблемы и внешний вид — вымышленные, см. промт, раздел «Юридическая гигиена».

const G5 = [3.58, 2.02, 1.40, 1.00, 0.79];
const G6 = [3.83, 2.36, 1.69, 1.31, 1.00, 0.79];
const G6S = [3.29, 2.15, 1.60, 1.26, 1.00, 0.82];

export const CARS = [
  // ---- Тир 1: гаражный дивизион ----
  {
    id: 'ladna2107', tier: 1, name: 'Ladna 2107 Klassik', proto: 'ВАЗ-2107',
    archetype: 'Классический советский седан, задний привод, лёгкий кузов',
    price: 9000, mass: 1050, powerHp: 75, redline: 5800, peakRpm: 3600,
    drive: 'RWD', gears: G5, finalDrive: 3.9, cd: 0.42, area: 1.9, wheelR: 0.30, gripMu: 0.92,
    torqueShape: 0.55, color: '#c8b48a',
    note: 'С него начинают все. Дёшев в ремонте, злой на свапе, прощает ошибки.',
  },
  {
    id: 'moskvich2140', tier: 1, name: 'Moskvich 2140 Retro', proto: 'Москвич-2140',
    archetype: 'Компактный заднеприводный седан 70-х',
    price: 11000, mass: 1080, powerHp: 78, redline: 5600, peakRpm: 3400,
    drive: 'RWD', gears: G5, finalDrive: 4.1, cd: 0.44, area: 1.85, wheelR: 0.30, gripMu: 0.90,
    torqueShape: 0.6, color: '#8a2f2f',
    note: 'Чуть тяжелее «классики», зато короче передачи — резче выходит со старта.',
  },
  {
    id: 'ladna2110', tier: 1, name: 'Ladna 2110 Sprint', proto: 'ВАЗ-2110',
    archetype: 'Переднеприводный седан конца 90-х',
    price: 14000, mass: 1080, powerHp: 92, redline: 6200, peakRpm: 4000,
    drive: 'FWD', gears: G5, finalDrive: 3.7, cd: 0.35, area: 1.95, wheelR: 0.31, gripMu: 0.95,
    torqueShape: 0.5, color: '#2f5f8a',
    note: 'Быстро стартует, пока мотор слабый. С ростом мощности начнёт буксовать.',
  },
  {
    id: 'nivka4x4', tier: 1, name: 'Nivka 4x4', proto: 'ВАЗ-2121 Нива',
    archetype: 'Лёгкий полноприводный внедорожник — нелепый, но цепкий',
    price: 15000, mass: 1250, powerHp: 82, redline: 5600, peakRpm: 3600,
    drive: 'AWD', gears: G5, finalDrive: 3.9, cd: 0.52, area: 2.3, wheelR: 0.34, gripMu: 0.98,
    torqueShape: 0.58, color: '#3f6b3f',
    note: 'Аэродинамика кирпича, но полный привод держит старт лучше любого седана.',
  },
  {
    id: 'volga24', tier: 1, name: 'Volga 24 Grom', proto: 'ГАЗ-24 «Волга»',
    archetype: 'Тяжёлый заднеприводный седан, культовый объект свапов',
    price: 16000, mass: 1450, powerHp: 95, redline: 5400, peakRpm: 3200,
    drive: 'RWD', gears: G5, finalDrive: 3.6, cd: 0.46, area: 2.15, wheelR: 0.33, gripMu: 0.93,
    torqueShape: 0.7, color: '#1f2a33',
    note: 'Тяжёлая и моментистая: стартует вяло, догоняет на второй половине дистанции.',
  },

  // ---- Тир 2: городской тюнинг ----
  {
    id: 'vesta', tier: 2, name: 'Ladna Vesta Sprint', proto: 'Lada Vesta',
    archetype: 'Современный переднеприводный седан',
    price: 32000, mass: 1250, powerHp: 122, redline: 6300, peakRpm: 4200,
    drive: 'FWD', gears: G6, finalDrive: 3.9, cd: 0.32, area: 2.0, wheelR: 0.32, gripMu: 1.0,
    torqueShape: 0.5, color: '#b9c7cf',
    note: 'Ровная машина без слабых мест — хорошая база для первых апгрейдов.',
  },
  {
    id: 'civicek', tier: 2, name: 'Civic EK Zero', proto: 'Honda Civic EK',
    archetype: 'Лёгкий JDM-хэтч, передний привод, высокие обороты',
    price: 35000, mass: 1050, powerHp: 130, redline: 7600, peakRpm: 5600,
    drive: 'FWD', gears: G5, finalDrive: 4.2, cd: 0.31, area: 1.8, wheelR: 0.30, gripMu: 1.02,
    torqueShape: 0.35, color: '#e6e6e6',
    note: 'Лёгкая и оборотистая: держи её в зелёной зоне — и она не проиграет.',
  },
  {
    id: 'golfgt', tier: 2, name: 'Golf GT-4', proto: 'VW Golf GTI Mk4',
    archetype: 'Европейский турбо-хэтч',
    price: 42000, mass: 1200, powerHp: 150, redline: 6800, peakRpm: 4800,
    drive: 'FWD', gears: G6, finalDrive: 3.7, cd: 0.33, area: 2.0, wheelR: 0.32, gripMu: 1.03,
    torqueShape: 0.45, color: '#2f3a44',
    note: 'Турбо тянет с низов — прощает ранние переключения.',
  },
  {
    id: 'focusst', tier: 2, name: 'Focus ST-X', proto: 'Ford Focus ST',
    archetype: 'Мощный переднеприводный хэтч',
    price: 55000, mass: 1330, powerHp: 225, redline: 6500, peakRpm: 4600,
    drive: 'FWD', gears: G6, finalDrive: 3.6, cd: 0.34, area: 2.1, wheelR: 0.33, gripMu: 1.04,
    torqueShape: 0.5, color: '#c8621f',
    note: 'Передний привод + много момента = буксует. Давление в шинах здесь решает.',
  },

  // ---- Тир 3: европейский спорт ----
  {
    id: 'bavaria46', tier: 3, name: 'Bavaria MR-46', proto: 'BMW E46 M3',
    archetype: 'Атмосферный рядный шестицилиндровый спорткар, задний привод',
    price: 95000, mass: 1450, powerHp: 343, redline: 8000, peakRpm: 6400,
    drive: 'RWD', gears: G6S, finalDrive: 3.6, cd: 0.31, area: 1.95, wheelR: 0.33, gripMu: 1.08,
    torqueShape: 0.4, color: '#4a6b8a',
    note: 'Школа заднего привода: если стартуешь идеально — уезжаешь от всех.',
  },
  {
    id: 'merkur32', tier: 3, name: 'Merkur C32 ARM', proto: 'Mercedes-Benz W203 C32 AMG',
    archetype: 'Компрессорный немецкий седан',
    price: 105000, mass: 1500, powerHp: 354, redline: 7000, peakRpm: 5600,
    drive: 'RWD', gears: G5, finalDrive: 3.3, cd: 0.30, area: 2.05, wheelR: 0.34, gripMu: 1.07,
    torqueShape: 0.6, color: '#1a1c1f',
    note: 'Момент с самых низов: стартует как молоток, но склонен к пробуксовке.',
  },
  {
    id: 'audas4', tier: 3, name: 'Auda S4 Allrad', proto: 'Audi S4 B5',
    archetype: 'Полноприводный турбо-седан',
    price: 88000, mass: 1550, powerHp: 265, redline: 6800, peakRpm: 4400,
    drive: 'AWD', gears: G6, finalDrive: 3.9, cd: 0.32, area: 2.05, wheelR: 0.33, gripMu: 1.06,
    torqueShape: 0.55, color: '#7c8891',
    note: 'Полный привод — «чит-код» на старте, но тяжелее и теряет на верхах.',
  },
  {
    id: 'impresa', tier: 3, name: 'Fubaru Impresa WRX', proto: 'Subaru Impreza WRX STI',
    archetype: 'Полноприводный раллийный турбо-седан',
    price: 92000, mass: 1470, powerHp: 300, redline: 7000, peakRpm: 4800,
    drive: 'AWD', gears: G6, finalDrive: 3.9, cd: 0.34, area: 2.05, wheelR: 0.33, gripMu: 1.05,
    torqueShape: 0.52, color: '#20458c',
    note: 'Жёсткий старт, короткие передачи — идеален на 1/4 мили, слабее на 1/2.',
  },
  {
    id: 'silvie', tier: 3, name: 'Nishan Silvie S15', proto: 'Nissan Silvia S15',
    archetype: 'Лёгкий заднеприводный турбо-купе',
    price: 80000, mass: 1250, powerHp: 250, redline: 7500, peakRpm: 5600,
    drive: 'RWD', gears: G6, finalDrive: 3.7, cd: 0.30, area: 1.85, wheelR: 0.31, gripMu: 1.04,
    torqueShape: 0.45, color: '#e8d44d',
    note: 'Лёгкая и вертлявая: самый высокий потенциал при полной прокачке тира 3.',
  },

  // ---- Тир 4: мощные седаны и маслкары ----
  {
    id: 'bavaria60', tier: 4, name: 'Bavaria MR-60', proto: 'BMW E60 M5',
    archetype: 'Атмосферный V10 в большом седане',
    price: 180000, mass: 1750, powerHp: 507, redline: 8250, peakRpm: 6500,
    drive: 'RWD', gears: G6S, finalDrive: 3.6, cd: 0.31, area: 2.1, wheelR: 0.34, gripMu: 1.10,
    torqueShape: 0.35, color: '#8b1e2d',
    note: 'Момент только на верхах: ошибся с передачей — потерял полсекунды.',
  },
  {
    id: 'merkur63', tier: 4, name: 'Merkur ARM 63', proto: 'Mercedes-Benz W211 E63 AMG',
    archetype: 'Атмосферный V8, тяжёлый и моментистый',
    price: 195000, mass: 1800, powerHp: 507, redline: 7200, peakRpm: 5200,
    drive: 'RWD', gears: G5, finalDrive: 3.1, cd: 0.30, area: 2.15, wheelR: 0.35, gripMu: 1.09,
    torqueShape: 0.65, color: '#2a2d31',
    note: 'Огромная тяга и огромная масса: буксует, потом выстреливает.',
  },
  {
    id: 'audars6', tier: 4, name: 'Auda RS6 Load', proto: 'Audi RS6 C5 Avant',
    archetype: 'Полноприводный турбо-универсал с чудовищным моментом',
    price: 190000, mass: 1870, powerHp: 450, redline: 6800, peakRpm: 4700,
    drive: 'AWD', gears: G6, finalDrive: 3.5, cd: 0.33, area: 2.2, wheelR: 0.35, gripMu: 1.07,
    torqueShape: 0.6, color: '#3b4a52',
    note: 'Стартует лучше всех в тире, но масса съедает преимущество на дистанции.',
  },
  {
    id: 'stallion', tier: 4, name: 'Stallion GT', proto: 'Ford Mustang GT S197',
    archetype: 'Американский заднеприводный маслкар',
    price: 150000, mass: 1600, powerHp: 300, redline: 6500, peakRpm: 4600,
    drive: 'RWD', gears: G5, finalDrive: 3.6, cd: 0.36, area: 2.15, wheelR: 0.34, gripMu: 1.03,
    torqueShape: 0.65, color: '#1c6b3a',
    note: 'Классика: слабее европейцев по цифрам, но дёшев в прокачке и красив.',
  },
  {
    id: 'skylane34', tier: 4, name: 'Nishan Skylane R34', proto: 'Nissan Skyline R34 GT-R',
    archetype: 'Полноприводный JDM-легенда с твин-турбо',
    price: 165000, mass: 1560, powerHp: 280, redline: 8000, peakRpm: 5600,
    drive: 'AWD', gears: G6, finalDrive: 3.5, cd: 0.32, area: 2.0, wheelR: 0.33, gripMu: 1.09,
    torqueShape: 0.5, color: '#4f6f92',
    note: 'Огромный запас на прокачку: со стоком скромен, после тюнинга — монстр.',
  },

  // ---- Тир 5: гиперкары ----
  {
    id: 'gtx35', tier: 5, name: 'GT-X R35', proto: 'Nissan GT-R R35',
    archetype: 'Полноприводный турбо-суперкар с launch control',
    price: 350000, mass: 1740, powerHp: 480, redline: 7200, peakRpm: 5200,
    drive: 'AWD', gears: G6S, finalDrive: 3.7, cd: 0.29, area: 2.05, wheelR: 0.35, gripMu: 1.15,
    torqueShape: 0.6, color: '#2b2b2b',
    note: 'Старт — его стихия: почти не буксует. На 1/2 мили его догоняют лёгкие.',
  },
  {
    id: 'porsha991', tier: 5, name: 'Porsha 991 TR', proto: 'Porsche 911 Turbo S',
    archetype: 'Полноприводное турбо-купе с задним смещением массы',
    price: 380000, mass: 1600, powerHp: 540, redline: 7500, peakRpm: 5500,
    drive: 'AWD', gears: G6S, finalDrive: 3.4, cd: 0.30, area: 1.95, wheelR: 0.34, gripMu: 1.16,
    torqueShape: 0.55, color: '#d8d8d8',
    note: 'Сбалансирован: и старт, и максималка. Универсальный финальный инструмент.',
  },
  {
    id: 'torro', tier: 5, name: 'Torro LP-610', proto: 'Lamborghini Huracán',
    archetype: 'Атмосферный V10, полный привод',
    price: 500000, mass: 1420, powerHp: 610, redline: 8500, peakRpm: 6500,
    drive: 'AWD', gears: G6S, finalDrive: 3.5, cd: 0.31, area: 1.95, wheelR: 0.34, gripMu: 1.14,
    torqueShape: 0.4, color: '#d8b23a',
    note: 'Лёгкий и оборотистый: требует точных переключений на 8000+, награда — время.',
  },
  {
    id: 'veyra', tier: 5, name: 'Veyra Ultra', proto: 'Bugatti Veyron',
    archetype: 'Квадро-турбо гиперкар, максимальная скорость как главный козырь',
    price: 900000, mass: 1900, powerHp: 1000, redline: 6800, peakRpm: 4600,
    drive: 'AWD', gears: G6S, finalDrive: 3.2, cd: 0.28, area: 2.1, wheelR: 0.36, gripMu: 1.12,
    torqueShape: 0.7, color: '#1b3a5c',
    note: 'На 1/2 мили ему нет равных. На 1/4 — слишком тяжёл для первого метра.',
  },
  {
    id: 'spectre', tier: 5, name: 'Spectre MK-0', proto: 'оригинальный дизайн',
    archetype: 'Прототип финального босса: гибрид всех школ',
    price: 0, mass: 1500, powerHp: 780, redline: 8200, peakRpm: 6000,
    drive: 'AWD', gears: G6S, finalDrive: 3.45, cd: 0.27, area: 1.95, wheelR: 0.35, gripMu: 1.18,
    torqueShape: 0.55, color: '#101014', locked: true,
    note: 'Не продаётся. Забирается только у финального босса.',
  },
];

export const carById = (id) => CARS.find((c) => c.id === id);
export const carsByTier = (tier) => CARS.filter((c) => c.tier === tier && !c.locked);
