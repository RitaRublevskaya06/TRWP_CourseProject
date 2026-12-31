/**
 * Тесты для проверки исправлений багов OCR:
 * 1. Восстановление запятых в процентах (1,5% вместо 15%)
 * 2. Отсечение мусорного текста (feds E)
 * 3. Состав читается и по варианту «(так:», который даёт OCR вместо «Состав:»
 */

const { parseLabel, isReadableName, recoverPercentSeparators, fatPercent, compositionLooksValid } = require('../src/services/labelOcr');

describe('isReadableName: латиница/цифры >30%, абракадабра, одиночные буквы', () => {
  test.each([
    ['– Ч – СОУСОЕВЫЙ «ТЕРИЯКИ З', false], // две одиночные буквы в «названии»
    ['МОЛОКО ВРНГЛБ ТЫГ', false],          // длинное слово без гласных
    ['Молоко MILK EXTRA 2', false],        // латиницы больше 30%
    ['Сок 1 2 3 4 5', false],              // цифры больше 30%
    ['ола довусьаа10024', false],          // смешанный токен «буквы+цифры»
    ['Кефир 1,5%', true],                  // 2 цифры из 9 — в пределах
    ['Гречневая ядрица быстроразваривающаяся', true],
  ])('%s → %s', (input, expected) => {
    expect(isReadableName(input)).toBe(expected);
  });
});

describe('recoverPercentSeparators: восстановление потерянной запятой в жирности', () => {
  test.each([
    // рядом слово «жир» + молочный продукт в тексте → запятая восстанавливается
    ['Кефир 15% жирность', 'Кефир 1,5% жирность'],
    ['Молоко 25% жир', 'Молоко 2,5% жир'],
    ['Сливки, массовая доля жира 35 %', 'Сливки, массовая доля жира 3,5 %'],
    // реальный случай: слово «КЕФИР» стоит на 60+ символов дальше процента
    ['КЕФИР, ОБОГАЩЕННЫЙ ПРОБИОТИКОМ И ЛАКТУЛОЗОЙ, МАССОВОЙ ДОЛЕЙ ЖИРА 15 %', 'КЕФИР, ОБОГАЩЕННЫЙ ПРОБИОТИКОМ И ЛАКТУЛОЗОЙ, МАССОВОЙ ДОЛЕЙ ЖИРА 1,5 %'],
    // уже с разделителем — не трогаем
    ['Кефир 1,5%', 'Кефир 1,5%'],
    ['Кефир 1.5%', 'Кефир 1.5%'],
    // нет слова «жир» рядом с процентом — не трогаем
    ['Сметана 20%', 'Сметана 20%'],
    ['Сливки 35%', 'Сливки 35%'],
    // 50% и больше — нормальный процент майонеза, не превращаем в «5,0%»
    ['Майонез, массовая доля жира не менее 50 %', 'Майонез, массовая доля жира не менее 50 %'],
    // нет молочного продукта в тексте — не трогаем
    ['Массовая доля жира 15 %', 'Массовая доля жира 15 %'],
  ])('%s → %s', (input, expected) => {
    expect(recoverPercentSeparators(input)).toBe(expected);
  });
});

describe('isReadableName: отсечение мусорных названий', () => {
  test.each([
    ['Кефир 1,5%', true],
    ['Майонез Провансаль', true],
    ['Молоко', true],
    ['Сок апельсин', true],
    ['Продукт', true],
    ['feds E', false],   // мусор — нет русских букв
    ['abc123', false],   // мусор — нет русских букв
    ['A B C', false],    // слишком короткие слова
    ['12345', false],    // нет букв
  ])('%s → %s', (input, expected) => {
    expect(isReadableName(input)).toBe(expected);
  });
});

describe('fatPercent: извлечение жирности', () => {
  test.each([
    ['Кефир 1,5% жирность', '1,5'],
    ['Молоко 2.5% жир.', '2,5'],
    ['Сливки 35% жирность', '35'],
    ['Сметана 15%', '15'],
    ['Продукт без процента', ''],
  ])('%s → %s', (input, expected) => {
    expect(fatPercent(input)).toBe(expected);
  });
});

describe('parseLabel: полный разбор этикетки', () => {
  test('кефир с жирностью', () => {
    const result = parseLabel('Кефир 1,5%\nСостав: молоко\nЖирность 1,5%');
    expect(result.name).toBe('Кефир 1,5%');
  });

  test('майонез без процента в названии', () => {
    const result = parseLabel('МАЙОНЕЗ\nПровансаль\nСостав: масло, яйцо');
    expect(result.name).toBe('Майонез');
  });

  test('мусорный текст не даёт названия', () => {
    const result = parseLabel('feds E\nabc123');
    expect(result.name).toBe('');
  });

  test('состав читается, если OCR распознал «Состав:» как «(так:»', () => {
    const result = parseLabel('Кефир 1,5%\n(так: молоко нормализованное, закваска.\nПищевая ценность: 41 ккал');
    expect(result.name).toBe('Кефир 1,5%');
    expect(result.composition).toContain('молоко');
    expect(result.composition).not.toContain('Пищевая');
  });

  test('состав обрезается на «Дата изготовления»', () => {
    const result = parseLabel('Кефир 1,5%\nСостав: молоко нормализованное, закваска.\nДата изготовления: 01.12.2026');
    expect(result.composition).toContain('молоко');
    expect(result.composition).not.toContain('изготов');
  });

  test('название находится, если OCR прочитал «ЙОГУРТ» как «ИОГУРТ», а края упаковки дал как «|»', () => {
    const result = parseLabel('| @® ИОГУРТ «ЛЕГКИЙ\n| МАССОВОЙ ДОЛЕЙ ЖИРА 10% |\nСостав: молоко нормализованное, сок клубничный');
    expect(result.name).toBe('Йогурт 1,0%');
  });

  test('края упаковки («|», «@», «®») не попадают в название', () => {
    const result = parseLabel('| @® ИОГУРТ «ЛЕГКИЙ\nМАССОВОЙ ДОЛЕЙ ЖИРА 10%');
    expect(result.name).not.toMatch(/[|@®]/);
  });

  test('масло: процент жирности не пишется, вместо него сорт — «Масло топленое»', () => {
    const result = parseLabel('МАСЛО ТОПЛЕНОЕ\nМАССОВАЯ ДОЛЯ ЖИРА 90 %\nСостав: молочный жир');
    expect(result.name).toBe('Масло топленое');
  });

  test('масло без сорта: «Масло 90%» → просто «Масло»', () => {
    const result = parseLabel('Масло 90%\nжирность 90%');
    expect(result.name).toBe('Масло');
  });

  test('масло оливковое: сорт добавляется к названию', () => {
    const result = parseLabel('Масло оливковое 99%\nСостав: оливковое масло');
    expect(result.name).toBe('Масло оливковое');
  });

  test('молочные продукты сохраняют процент: «Кефир 1,5%» не ломается правилом жиров', () => {
    const result = parseLabel('Кефир 1,5%\nСостав: молоко');
    expect(result.name).toBe('Кефир 1,5%');
  });

  test('слово «масло» из инструкции на этикетке не подменяет настоящую крупу', () => {
    const result = parseLabel('Крупа гречневая ядрица быстроразваривающаяся\nСтоловая ложка масла сливочного\nСостав: ядрица гречневая');
    expect(result.name).toBe('Крупа гречневая ядрица быстроразваривающаяся');
  });

  test('очистка состава: латинская тарабарщина, хвост с «Количество» и висячие символы убираются', () => {
    const result = parseLabel([
      'Кефир 1,5%',
      "(так: молоко нормализованное пастеризованное, KOMLEHTT / ‘лактулозы, закваска, приготовленная на кефирных fk,",
      'обогащенная бифидобактериями. Количество Worosuoci 4 миродуанов, 1 гпродукта, не менее 13107'
    ].join('\n'));
    expect(result.composition).toContain('молоко нормализованное');
    expect(result.composition).toContain('лактулозы');
    expect(result.composition).toContain('бифидобактериями');
    expect(result.composition).not.toMatch(/KOMLEHTT|Worosuoci|миродуанов|fk/i);
    expect(result.composition).not.toMatch(/[‘’/'"\\]/);
    expect(result.composition).not.toMatch(/\s,/);
  });

  test('очистка: слэши, кавычки и тире между словами не остаются', () => {
    const result = parseLabel('Творог 5%\nСостав: молоко / \'закваска\' — фермент');
    expect(result.composition).toContain('молоко');
    expect(result.composition).toContain('закваска');
    expect(result.composition).toContain('фермент');
    expect(result.composition).not.toMatch(/[/']/);
  });
});

describe('isReadableName: цифра и буква слитно — обрывок OCR, не название', () => {
  test('«7a УГЛЕВОЙР» (дата/партия с обратной стороны) — не название', () => {
    expect(isReadableName('7a УГЛЕВОЙР')).toBe(false);
    expect(isReadableName('2шт 10кг')).toBe(false);
  });

  test('«Кефир 2,5%» и «Масло топленое» проходят как раньше', () => {
    expect(isReadableName('Кефир 2,5%')).toBe(true);
    expect(isReadableName('Масло топленое')).toBe(true);
  });
});

describe('isReadableName: усиленные правила от галлюцинаций и обрывков', () => {
  test('смешанный регистр («БетЕВай») — не название; капс и Title case не задеты', () => {
    expect(isReadableName('БетЕВай')).toBe(false);
    expect(isReadableName('КЕФИР')).toBe(true);
    expect(isReadableName('Городень')).toBe(true);
  });

  test('«КОЛО еае Fe» — латиница/короткие токены/одногласное слово — не название', () => {
    expect(isReadableName('КОЛО еае Fe')).toBe(false);
  });

  test('прилагательное без слова-продукта («Обогащённый») — не название; с продуктом проходит', () => {
    expect(isReadableName('Обогащённый')).toBe(false);
    expect(isReadableName('Кефир Обогащённый')).toBe(true);
    expect(isReadableName('Соус Соевый Терияки')).toBe(true);
    expect(isReadableName('Масло топленое')).toBe(true);
  });
});

describe('parseLabel: имя по слову-продукту из сырого текста (fallback)', () => {
  test('название-прилагательное заменяется на «Кефир» из слова-продукта в тексте', () => {
    const result = parseLabel('GOP ОБОГАЩЁННЫЙ\nБИФИДОБАКТЕРИЯМИ\nИЗГОТОВЛЕН ИЗ МОЛОКА НОРМАЛИЗОВАННОГО\nПРИГОТОВЛЕННОЙ НА КЕФИРНЫХ ГРИБКАХ\nПищевая ценность 100 г продукта: белки - 3.2');
    expect(result.name).toBe('Кефир');
  });

  test('текст без слова-продукта даёт пустое имя, а не выдуманное', () => {
    const result = parseLabel('Боос АА сте\nБетЕВай\nREx GEHL\nноси wi fo');
    expect(result.name).toBe('');
  });
});

describe('parseLabel: артефакты дефисных переносов майонезной этикетки', () => {
  test('переносы склеиваются, боковой шум убирается, обрезка по запятой', () => {
    const result = parseLabel([
      'СОСТАВ: маспо подсолнечное рафинированное',
      'дезодорированное, вода питьевая, уксус спирто-',
      '„вой 9 %, сахар, загустители: крахмал модифици- §         оная',
      '2     ‘рованный, гуаровая камедь, ксантановая камедь, SEs',
      '2|   сухой яичный желток, соль Йодированная, декс®',
      'троза, консервант сорбат калия',
      'ПИЩЕВАЯ ЦЕННОСТЬ 100 Г ПРОДУКТА'
    ].join('\n'));
    expect(result.composition).toContain('спиртовой');
    expect(result.composition).toContain('модифицированный');
    expect(result.composition).not.toMatch(/спирто вой/);
    expect(result.composition).not.toContain('§');
    expect(result.composition).not.toMatch(/,\s*$/);
    expect(result.composition.length).toBeLessThanOrEqual(200);
  });

  test('«Кефир 1,5%» не сломан', () => {
    const result = parseLabel('Кефир 1,5%\nСостав: молоко, сахар, вода питьевая');
    expect(result.name).toBe('Кефир 1,5%');
    expect(result.composition).toContain('молоко');
    expect(result.composition).toContain('вода питьевая');
  });
});

describe('compositionLooksValid: мусорный состав не показывается', () => {
  test('старый мусорный состав кефира (латинские слова среди кириллицы) — не валиден', () => {
    const garbage = 'молоко нормализованное пастеризованное, KOMLEHTT / ’лактулозы, закваска, приготовленная на кефирных, обогащенная бифидобактериями. Количество Worosuoci 4 миродуанов, 1 гпродукта, не менее 13107';
    expect(compositionLooksValid(garbage)).toBe(false);
  });

  test('чистый состав валиден, обрывок из двух слов и латиница с цифрами — нет', () => {
    expect(compositionLooksValid('молоко нормализованное пастеризованное, лактулоза, закваска на кефирных грибках, бифидобактерии')).toBe(true);
    expect(compositionLooksValid('молоко, сахар')).toBe(false);
    expect(compositionLooksValid('MILK POWDER 42 107 550')).toBe(false);
    expect(compositionLooksValid('')).toBe(false);
  });

  test('parseLabel: тарабарный «состав» заменяется пустым полем', () => {
    const result = parseLabel('Нечто\nСостав: XOLNA 45 mira2 100г product 55090');
    expect(result.composition).toBe('');
  });
});
