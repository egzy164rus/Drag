// Три карьеры. Выбор на загрузочном экране меняет стартовую машину, деньги и правила игры.

export const CAREERS = [
  {
    id: 'garage',
    name: 'Гаражная легенда',
    tag: 'Российский автопром',
    color: '#d99a3a',
    startCar: 'ladna2107',
    startCash: 12000,
    startGold: 3,
    lines: [
      'Ты вырос в гараже с «классикой» и знаешь, что можно вытащить из 75 лошадей.',
      'Старт: Ladna 2107 Klassik, задний привод, лёгкий кузов.',
    ],
    perks: [
      { text: 'Апгрейды дешевле на 15%', mod: { upgradeCostMul: 0.85 } },
      { text: 'Разбор машины даёт +25% деталей', mod: { stripMul: 1.25 } },
    ],
    mods: { upgradeCostMul: 0.85, stripMul: 1.25 },
  },
  {
    id: 'street',
    name: 'Ночной стритрейсер',
    tag: 'JDM и немецкий тюнинг',
    color: '#5fa8d3',
    startCar: 'civicek',
    startCash: 20000,
    startGold: 5,
    lines: [
      'Ты вырос на ночных парковках и знаешь, где стоит камера, а где нет.',
      'Старт: Civic EK Zero, передний привод, высокие обороты.',
    ],
    perks: [
      { text: 'Зелёная зона переключения шире на 30%', mod: { shiftZoneMul: 1.3 } },
      { text: 'Дейлики платят на 20% больше', mod: { dailyMul: 1.2 } },
    ],
    mods: { shiftZoneMul: 1.3, dailyMul: 1.2, upgradeCostMul: 1 },
  },
  {
    id: 'tuner',
    name: 'Инженер-тюнер',
    tag: 'Свапы и настройка',
    color: '#7ac47a',
    startCar: 'volga24',
    startCash: 15000,
    startGold: 4,
    lines: [
      'Ты не гонщик, ты тот, кто собирает машины, на которых потом выигрывают другие.',
      'Старт: Volga 24 Grom — тяжёлая, моментистая, с огромным потенциалом свапа.',
    ],
    perks: [
      { text: 'Нитро мощнее и дольше (+2 сек, +12% к бусту)', mod: { nitroMul: 1.4, nitroSeconds: 3.2 } },
      { text: 'Переключения на 15% быстрее', mod: { shiftTimeMul: 0.85 } },
    ],
    mods: { nitroMul: 1.4, nitroSeconds: 3.2, shiftTimeMul: 0.85 },
  },
];

export const careerById = (id) => CAREERS.find((c) => c.id === id);
