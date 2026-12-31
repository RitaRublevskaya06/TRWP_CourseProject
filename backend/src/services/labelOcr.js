const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');

const SKIP_LINE = /^(состав|хранить|хранит|масса нетто|масса|годен|изготовитель|пищевая|ценность|белки|жиры|углеводы|ккал|энергетическая|адрес|ту)\b/i;

function typeNameOf(name) {
  const text = String(name || '').toLowerCase();
  const has = (...parts) => parts.some((part) => text.includes(part));
  if (has('куриц', 'индейк', 'утк')) return 'Птица';
  if (has('свинин', 'говядин', 'бекон', 'ветчин', 'фарш')) return 'Мясо';
  if (has('лосос', 'треск', 'рыб', 'кревет', 'тунец')) return 'Рыба';
  if (has('молок', 'кефир', 'йогурт', 'творог', 'сыр', 'сметан', 'сливк')) return 'Молочное';
  if (has('греч', 'рис', 'овсян', 'макарон', 'мука', 'перлов', 'пшено', 'булгур')) return 'Крупы и макароны';
  if (has('яблок', 'банан', 'клубник', 'изюм', 'лимон')) return 'Фрукты';
  if (has('картоф', 'морков', 'лук', 'кабач', 'тыкв', 'огурец', 'помидор', 'капуст', 'шпинат', 'брокколи', 'перец', 'чеснок')) return 'Овощи';
  if (has('яйц')) return 'Яйца';
  if (has('масло')) return 'Масла';
  if (has('вода', 'сок', 'чай', 'кофе')) return 'Напитки';
  return 'Прочее';
}

const PRODUCT_WORDS = [
  ['кефир', 'Кефир'],
  ['молоко', 'Молоко'],
  ['йогурт', 'Йогурт'],
  ['творог', 'Творог'],
  ['сметана', 'Сметана'],
  ['ряженка', 'Ряженка'],
  ['сливки', 'Сливки'],
  ['майонез', 'Майонез'],
  ['масло', 'Масло'],
  ['сок', 'Сок'],
  ['вода', 'Вода'],
  ['чай', 'Чай'],
  ['кофе', 'Кофе'],
  ['сыр', 'Сыр'],
  ['творожок', 'Творожок'],
  ['простокваша', 'Простокваша'],
  ['айран', 'Айран'],
  ['кумыс', 'Кумыс']
];

function isReadableName(name) {
  const text = String(name || '').trim();
  if (/[=|<>]/.test(text)) return false;

  // Требуем минимум 3 русские буквы (отсекаем мусор типа "feds E", "EETEL")
  const russianLetters = (text.match(/[а-яё]/gi) || []).length;
  if (russianLetters < 3) return false;

  // Требуем, чтобы большинство букв были русскими (отсекаем латиницу с парой русских)
  const allLetters = (text.match(/[a-zа-яё]/gi) || []).length;
  if (russianLetters / allLetters < 0.5) return false;

  // Латиница или цифры занимают больше 30% символов — название не читаемое
  const latin = (text.match(/[a-z]/gi) || []).length;
  const digits = (text.match(/[0-9]/g) || []).length;
  if (text.length && (latin / text.length > 0.3 || digits / text.length > 0.3)) return false;

  const words = text.split(/\s+/).filter(Boolean);

  // Абракадабра: длинное слово без гласных или почти из одних гласных («ВРНГЛБ», «ЕЕЕЕЕ»)
  const gibberish = words.some((word) => {
    const lettersOnly = (word.match(/[а-яё]/gi) || []).join('');
    if (lettersOnly.length >= 5) {
      const vowels = (lettersOnly.match(/[аеиоуыэюя]/gi) || []).length;
      return vowels === 0 || vowels / lettersOnly.length > 0.7;
    }
    return false;
  });
  if (gibberish) return false;

  // Названия продуктов не содержат нескольких одиночных букв («– Ч – … З»)
  const singleLetterWords = words.filter((word) => (word.match(/[а-яёa-z]/gi) || []).length === 1).length;
  if (singleLetterWords >= 2) return false;

  // Смешанные токены «буквы+цифры» («довусьаа10024») — не названия
  const mixedToken = words.some((word) => /[а-яё]/i.test(word) && (word.match(/[0-9]/g) || []).length >= 2);
  if (mixedToken) return false;

  // Цифра и буква слитно без «%» («7a», «5x», «2шт») — обрывок даты/партии, не название
  const gluedToken = words.some((word) => /[0-9][a-zа-яё]|[a-zа-яё][0-9]/i.test(word) && !/%/.test(word));
  if (gluedToken) return false;

  // Истинно смешанный регистр внутри слова («БетЕВай»: после первой буквы есть и заглавные,
  // и строчные) — обрывок или галлюцинация ИИ. Капс целиком («КЕФИР») и Title case не задеваем
  const mixedCase = words.some((word) => {
    const letters = word.replace(/[^a-zа-яё]/gi, '');
    if (letters.length < 3) return false;
    const rest = letters.slice(1);
    return /[А-ЯЁA-Z]/.test(rest) && /[а-яёa-z]/.test(rest);
  });
  if (mixedCase) return false;

  // Два и больше коротких токена («КОЛО eae Fe») — мусор, не название
  const shortTokens = words.filter((word) => (word.match(/[a-zа-яё0-9]/gi) || []).length < 3).length;
  if (shortTokens >= 2) return false;

  // Короткое слово из одних гласных («еае») — шум распознавания
  const allVowelShort = words.some((word) => {
    const lettersOnly = (word.match(/[аеиоуыэюя]/gi) || []).join('');
    return lettersOnly.length >= 3 && lettersOnly.length <= 4 && lettersOnly.length === word.replace(/[^а-яё]/gi, '').length;
  });
  if (allVowelShort) return false;

  // Имя целиком из прилагательных без слова-продукта («Обогащённый») — обрывок этикетки;
  // «Гречневая ядрица» не задевается: есть существительное
  const lowName = text.toLowerCase().replace(/ё/g, 'е');
  const nounStems = PRODUCT_WORDS.map(([stem]) => stem).concat(STICKY_WORD_PAIRS.map(([stem]) => stem));
  const hasProductNoun = nounStems.some((stem) => {
    const s = stem.toLowerCase().replace(/ё/g, 'е');
    return lowName.includes(s) || lowName.includes(s.replace(/й/g, 'и'));
  });
  const isAdjWord = (word) => {
    const w = word.toLowerCase().replace(/ё/g, 'е');
    return w.length >= 6 && /(енный|ный|вый|ая|ое|ые)$/.test(w);
  };
  const longWords = words.filter((word) => (word.match(/[а-яёa-z]/gi) || []).length >= 6);
  if (longWords.length > 0 && longWords.every(isAdjWord) && !hasProductNoun) return false;

  // Слово из 3 букв с одной гласной («сте» из «Боос сте») — шум; продуктовые («сыр», «чай») не задеваем
  const noun3 = new Set(nounStems.map((stem) => stem.toLowerCase().replace(/ё/g, 'е')).filter((s) => s.length === 3));
  const weirdShort = words.some((word) => {
    const letters = (word.match(/[а-яё]/gi) || []).join('');
    if (letters.length !== 3) return false;
    const vowels = (letters.match(/[аеиоуыэюя]/gi) || []).length;
    return vowels === 1 && !noun3.has(letters.toLowerCase());
  });
  if (weirdShort) return false;

  const longWord = words.some((word) => (word.match(/[a-zа-яё]/gi) || []).length >= 4);
  const letters = text.match(/[a-zа-яё]/gi) || [];
  return longWord && letters.length >= 4;
}

function fatPercent(text) {
  const source = String(text || '');
  
  // Паттерны для поиска процентов с разделителем (1,5% или 1.5%)
  const found = [...source.matchAll(/(\d{1,2})(?:[.,](\d))?\s*%/g)];
  if (!found.length) return '';
  
  const nearFat = found.find((match) => {
    const around = source.slice(Math.max(0, match.index - 24), match.index + match[0].length + 24).toLowerCase();
    return around.includes('жир');
  }) || found[0];
  
  const whole = String(Number(nearFat[1]));
  const fraction = nearFat[2] ? `,${nearFat[2]}` : '';
  return `${whole}${fraction}`;
}

// Дефисные переносы этикетки («спирто-⏎вой»): строка содержит дефис, после которого
// до конца строки нет кириллицы (только боковой шум — «⎵J», «⎵§») — это перенос:
// срезаем хвост от дефиса и сливаем со следующей строкой, срезав её ведущий шум
function mergeHyphenBreaks(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map((line) => line.trim());
  const out = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    const hyphen = prev ? prev.match(/[а-яёa-z]-[^а-яё]*$/) : null;
    if (hyphen) {
      // hyphen.index — буква перед дефисом; срезаем от дефиса включительно
      out[out.length - 1] = prev.slice(0, hyphen.index + 1) + line.replace(/^[^а-яёА-ЯЁa-z]*/, '');
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

// Постобработка: восстановление потерянных запятых в процентах
function recoverPercentSeparators(text) {
  // Слово продукта на этикетке может стоять далеко от процента
  // («КЕФИР, ОБОГАЩЕННЫЙ… МАССОВОЙ ДОЛЕЙ ЖИРА 1,5 %»), поэтому ищем его
  // по всему тексту, а «жир» — только рядом с самим процентом.
  const lower = String(text || '').toLowerCase();
  const hasProductWord = /кефир|молок|йогурт|творог|ряженк|сметан|сливк|простокваш|айран|кумыс/.test(lower);

  // Паттерн: двузначное число перед % без разделителя
  // Добавляем запятую ТОЛЬКО если это похоже на потерянный разделитель:
  // - Первая цифра 1-9 (не 0)
  // - Вторая цифра 0-9
  // - Результат должен быть в разумном диапазоне для жирности (0.1% - 99.9%)
  // - Контекст содержит «жир» или «fat»
  const percentPattern = /(\d)(\d)(\s*)%/g;
  const result = text.replace(percentPattern, (match, a, b, gap, offset) => {
    const context = text.slice(Math.max(0, offset - 30), offset + match.length + 10).toLowerCase();

    // Если нет ключевого слова «жир» — не меняем
    if (!context.includes('жир') && !context.includes('fat')) {
      return match;
    }

    const value = Number(a + b); // 15, 25, 50

    // Критерий: если вторая цифра 0 или 5, И значение <= 35 — возможно, нужна запятая
    // Типичные случаи: 15 → 1.5, 25 → 2.5, но 50 → остаётся 50
    if (value <= 35 && (b === '0' || b === '5')) {
      // Молочный продукт в тексте этикетки — правдоподобно потерянная запятая
      if (hasProductWord) {
        return `${a},${b}${gap}%`;
      }
    }

    return match;
  });

  return result;
}

function findProductWord(text) {
  const low = String(text || '').toLowerCase().replace(/ё/g, 'е');
  // Tesseract часто путает «Й» и «И» («ИОГУРТ» вместо «ЙОГУРТ») — ищем и так, и так
  const lowAlt = low.replace(/й/g, 'и');
  return PRODUCT_WORDS.find(([stem]) => low.includes(stem) || lowAlt.includes(stem.replace(/й/g, 'и')));
}

// Есть ли в тексте слово-продукт (справочник + известные пары «соус соевый», «каша гречн» и т.п.)
function nameHasProductWord(text) {
  const low = String(text || '').toLowerCase().replace(/ё/g, 'е');
  const stems = PRODUCT_WORDS.map(([stem]) => stem).concat(STICKY_WORD_PAIRS.flat());
  return stems.some((stem) => {
    const stemE = stem.toLowerCase().replace(/ё/g, 'е');
    return low.includes(stemE) || low.includes(stemE.replace(/й/g, 'и'));
  });
}

// Сорта жиров: для масла/маргарина процент жирности не часть названия
const FAT_SORT_WORDS = ['топленое', 'гхи', 'сливочное', 'растительное', 'оливковое', 'подсолнечное', 'кукурузное', 'кокосовое', 'пальмовое', 'соевое', 'рапсовое', 'льняное'];

// Итоговое имя по найденному слову продукта: жиры — с сортом, остальные — с жирностью
function productNameFrom(product, raw, fallback) {
  if (product[0] === 'масло' || product[0] === 'маргарин') {
    const low = String(raw || '').toLowerCase().replace(/ё/g, 'е');
    const sort = FAT_SORT_WORDS.find((word) => low.includes(word));
    return sort ? `${product[1]} ${sort}` : product[1];
  }
  const percent = fatPercent(fallback) || fatPercent(raw);
  return percent ? `${product[1]} ${percent}%` : product[1];
}

// Строки-описания с этикетки (пищевая ценность, жирность) — не названия продукта
const NAME_STOP = /массовая\s+доля|жира\s+в\s|энергетическая|на\s+100\s*г|срок\s+(годности|хранения)|состав\b/i;

// Склейки при OCR: слово содержит оба стемма известных слов → вставить пробел
const STICKY_WORD_PAIRS = [
  ['масло', 'сливоч'], ['масло', 'топлен'], ['масло', 'оливк'], ['масло', 'подсолнеч'],
  ['молоко', 'цельн'], ['молоко', 'топлен'], ['молоко', 'сгущен'],
  ['кефир', 'обогащен'], ['йогурт', 'клубнич'], ['йогурт', 'питьев'],
  ['сок', 'яблоч'], ['сок', 'апельсин'], ['сок', 'вишн'], ['сок', 'томат'], ['сок', 'персик'],
  ['каша', 'тыкв'], ['каша', 'гречн'], ['хлеб', 'бородин'], ['сыр', 'плавлен'],
  ['сметана', 'крестьян'], ['творог', 'крестьян'], ['соус', 'соев'], ['соус', 'сырн'],
  ['крупа', 'ядриц'], ['пломбир', 'лассом']
];

// «СОУССОЕВЫЙ» → «Соус соевый»: разрез СЛОВА на границе двух знакомых стеммов
function unglueWord(word) {
  const low = word.toLowerCase().replace(/ё/g, 'е');
  if (low.length < 8) return word; // короткие слова не склеиваются
  for (const [first, second] of STICKY_WORD_PAIRS) {
    const firstEnd = low.indexOf(first) + first.length;
    if (low.indexOf(first) === 0 && low.indexOf(second) === firstEnd) {
      return word.slice(0, first.length) + ' ' + word.slice(first.length);
    }
  }
  return word;
}

// КАПС-название → Sentence case («СОУССОЕВЫЙ ТЕРИЯКИ» → «Соуссоевый терияки»);
// слова с цифрами/% не трогаются («Кефир 1,5%», «Майонез 50%» не ломаются)
function sentenceCase(name) {
  const text = String(name || '').trim();
  const letters = text.replace(/[^а-яёa-z]/gi, '');
  if (letters.length < 2 || letters !== letters.toUpperCase()) return text;
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(' ');
}

function polishName(name) {
  return sentenceCase(String(name || '').split(/\s+/).map(unglueWord).join(' '));
}

function canonicalName(raw, fallback) {
  // Строка заголовка — главный источник: слова из состава и из инструкции на этикетке
  // («обжарить в масле») не должны подменять продукт. По всему тексту ищем только
  // если заголовка нет или он нечитаемый.
  if (fallback && isReadableName(fallback)) {
    const own = findProductWord(fallback);
    if (own) return productNameFrom(own, raw, fallback);
    return polishName(fallback.slice(0, 150));
  }
  const product = findProductWord(raw);
  if (product) return productNameFrom(product, raw, '');
  return '';
}

function nameLookupKeys(name) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  const withComma = clean.replace(/(\d)\.(\d)/g, '$1,$2');
  const withDot = clean.replace(/(\d),(\d)/g, '$1.$2');
  return [...new Set([clean, withComma, withDot])];
}

// Латинские слова, допустимые в составе (всё остальное латиницей — мусор OCR)
const LATIN_KEEP = new Set(['protein', 'proteins', 'vitamin', 'vitamins', 'calcium', 'iron', 'fiber', 'kcal', 'kj', 'mg', 'iu']);

// Кириллическое слово похоже на настоящее, если в нём есть обычные гласные
// и больше одной буквы — « Worosuoci» отсекается латиницей, «ъъъ» — отсутствием гласных
function looksLikeRussianWord(word) {
  const cyr = (word.match(/[а-яё]/gi) || []).length;
  if (cyr < 2) return false;
  const vowels = (word.match(/[аеиоуыэюя]/gi) || []).length;
  return vowels >= 1;
}

// Очистка состава от OCR-мусора: слова чистим по одному, запятые между ними сохраняем
function cleanComposition(text) {
  if (!text) return '';

  let cleaned = text.replace(/[а-яёa-z0-9'’]+/gi, (word) => {
    const low = word.toLowerCase();
    if (!/[а-яё]/.test(low)) {
      // Латиница и цифры: оставляем только общеизвестные слова из белого списка
      return LATIN_KEEP.has(low) ? word : ' ';
    }
    return looksLikeRussianWord(word) ? word : ' ';
  });

  cleaned = cleaned
    // Одиночные странные символы (слэши, кавычки, тире, скобки, параграф, пайп, ®,
    // мягкий перенос) — не часть слов
    .replace(/\s*[/\\'"‘’«»„“”(){}[\]<>*+=·—–§|®\u00AD-]+\s*/g, ' ')
    // Повторные и висячие разделители
    .replace(/([,.;])\s*(?:[,.;]\s*)+/g, '$1 ')
    .replace(/\s+,/g, ',')
    .replace(/[,;](?=\S)/g, ', ')
    .replace(/^[,.;\s]+|[,.;\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    // Разорванный переносом «модифици-§-рованный» майонезной этикетки — известный обломок
    .replace(/модифици\s*§?\s*оная\s+рованн[а-яёa-z]*/gi, 'модифицированный');

  // Если после очистки осталось слишком мало осмысленного текста — не используем
  const russianWords = (cleaned.match(/[а-яё]{3,}/gi) || []).length;
  const russianChars = (cleaned.match(/[а-яё]/gi) || []).length;
  if (russianWords < 3 && russianChars < 20) {
    return '';
  }

  // Ограничиваем длину и не рвём слово: обрезка — по последней запятой (только если режем)
  let limited = cleaned;
  if (limited.length > 200) {
    limited = limited.slice(0, 200);
    const lastComma = limited.lastIndexOf(',');
    if (lastComma > 60) limited = limited.slice(0, lastComma);
  }
  return limited.replace(/[,;\s]+$/, '').trim();
}

// Санитарный фильтр состава: годен к показу только осмысленный русский текст,
// иначе поле остаётся пустым с плейсхолдером «впишите вручную» — мусор не показываем.
// Зеркалит одноимённую проверку в клиентской модалке (frontend pageHelpers.js).
function compositionLooksValid(text) {
  const str = String(text || '');
  if (!str.trim()) return false;
  const cyrWords = str.match(/[а-яё]{3,}/gi) || [];
  if (cyrWords.length < 3) return false;
  const latinWords = str.match(/[a-z]{3,}/gi) || [];
  if (latinWords.length >= 2) return false;
  const all = str.replace(/[^a-zа-яё0-9]/gi, '');
  if (!all) return false;
  const foreign = str.replace(/[^a-z0-9]/gi, '').length;
  return foreign / all.length <= 0.3;
}

// Маркеры конца блока состава (тот же список, что в разрезе по «Состав:»)
const COMPOSITION_END = /пищев|ценност|хранить|энергет|изготов|дата|годен|количеств|может\s+содерж|\bту\b/i;

// Fallback: если маркера «Состав:» OCR не распознал, берём строки после строки
// названия до первого маркера конца блока — содержательные строки там это состав
function fallbackComposition(lines, nameLineIndex) {
  if (nameLineIndex < 0) return '';
  const collected = [];
  for (let i = nameLineIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (COMPOSITION_END.test(line)) break;
    // содержательные строки: длинные, с русскими буквами
    const cyr = (line.match(/[а-яё]/gi) || []).length;
    if (line.length >= 12 && cyr >= 6) collected.push(line);
    if (collected.join(' ').length > 400) break;
  }
  // Состав — блок минимум из двух содержательных строк; одна строка — случайный текст
  return collected.length >= 2 ? collected.join(', ') : '';
}

function parseLabel(rawText, titleLineHint, sourceLines) {
  const raw = String(rawText || '').replace(/\r/g, '');

  // Постобработка: склейка дефисных переносов + восстановление потерянных запятых
  const processedRaw = recoverPercentSeparators(mergeHyphenBreaks(raw));
  
  // Края упаковки OCR рисует как «|», «@», «®» — чистим до выбора строки с названием.
  // Для строки названия дополнительно снимаем мусорные токены: тире, одиночные
  // буквы («— Ч —»), чистые цифры и обрамляющие кавычки/символы.
  const lines = processedRaw
    .split('\n')
    .map((line) => line.replace(/[|@®©™•·]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const nameLines = lines.map((line) => line
    .split(/\s+/)
    .map((token) => token.replace(/^[^а-яёa-z0-9]+|[^а-яёa-z0-9%]+$/gi, ''))
    .filter((token) => token && !/^[^а-яёa-z]{1,3}$/.test(token) && !/^[а-яёa-z]$/.test(token) && !/^\d+$/.test(token))
    .join(' ')
    .trim());
  // Строка названия: bbox-подсказка от readLabel (крупная лицевая строка) имеет приоритет,
  // иначе — первая «осмысленная» строка; найденный индекс нужен для fallback-состава
  let nameLine = '';
  let nameLineIdx = -1;
  if (titleLineHint && isReadableName(titleLineHint) && !SKIP_LINE.test(titleLineHint)) {
    nameLine = titleLineHint;
    nameLineIdx = sourceLines
      ? sourceLines.findIndex((line) => line.slice(0, 12) === titleLineHint.slice(0, 12))
      : -1;
  }
  if (!nameLine) {
    nameLine = nameLines.find((line) => {
      const letters = line.replace(/[^a-zа-яё]/gi, '');
      // Обрывок строки («ити ФРУКТОВОЙ…»): короткое строчное слово в начале — не название
      return letters.length >= 3 && !SKIP_LINE.test(line) && !/^[а-яё]{1,3}\s/.test(line) && !NAME_STOP.test(line);
    }) || '';
    nameLineIdx = nameLines.indexOf(nameLine);
  }
  const name = canonicalName(processedRaw, nameLine);
  // Читаемое имя обязано нести слово-продукт («Боос сте», «Обогащённый» без «кефир» — не имена).
  // Если не несёт — повторный поиск слова-продукта прямо в сыром тексте («КЕФИР ОБОГАЩЁННЫЙ»);
  // и там его нет — имя пустое, пользователь впишет вручную
  const nameOk = (value) => isReadableName(value) && nameHasProductWord(value);
  const fallbackName = (() => {
    const product = findProductWord(processedRaw);
    return product ? productNameFrom(product, processedRaw, nameLine || '') : '';
  })();
  const finalName = nameOk(name) ? name : (nameOk(fallbackName) ? fallbackName : '');
  // «Состав:» OCR часто читает как «(так:» — берём оба варианта.
  // Хвост после состава начинается со слов про пищевую ценность, сроки
  // и «количество микроорганизмов» — обрезаем по этим маркерам.
  const compositionMatch = processedRaw.match(/(?:состав|\(\s*так)\s*[:\-]?\s*([\s\S]{0,500})/i);
  const rawComposition = compositionMatch
    ? compositionMatch[1].split(/пищев|ценност|хранить|энергет|изготов|дата|годен|количеств|может\s+содерж|\bту\b/i)[0].replace(/\s+/g, ' ').trim()
    : fallbackComposition(sourceLines || [], nameLineIdx);
  const cleanedComposition = cleanComposition(rawComposition);
  const composition = compositionLooksValid(cleanedComposition) ? cleanedComposition : '';
  const kcalMatch = processedRaw.match(/(\d{2,4}(?:[.,]\d)?)\s*ккал/i);
  const calories = kcalMatch ? Number(String(kcalMatch[1]).replace(',', '.')) : null;
  return {
    rawText: processedRaw,
    name: finalName,
    composition,
    caloriesPer100g: Number.isFinite(calories) ? calories : null,
    unit: /мл/i.test(processedRaw) ? 'мл' : 'г'
  };
}

// Центр снимка (обычно этикетка) тёмный? Тогда текст светлый на чёрном — нужна инверсия
async function centerIsDark(filePath) {
  try {
    const meta = await sharp(filePath).metadata();
    const width = Math.max(1, Math.floor((meta.width || 800) * 0.6));
    const height = Math.max(1, Math.floor((meta.height || 600) * 0.6));
    const stats = await sharp(filePath)
      .extract({ left: Math.floor(((meta.width || 800) - width) / 2), top: Math.floor(((meta.height || 600) - height) / 2), width, height })
      .grayscale()
      .stats();
    return stats.channels[0].mean < 110;
  } catch (error) {
    return false;
  }
}

async function prepareImage(filePath, angle, forceInvert = false) {
  const out = path.join(os.tmpdir(), `label-${Date.now()}-${angle}-${Math.floor(Math.random() * 1000)}.png`);
  // Смягчаем контраст (1.35 → 1.2) для сохранения мелких символов (запятые, точки)
  let image = sharp(filePath).rotate().resize({ width: 1600, withoutEnlargement: true }).grayscale().normalize();
  // Тёмная этикетка (текст светлый на чёрном): инвертируем, иначе Tesseract не видит буквы
  if (forceInvert || (await centerIsDark(filePath))) image = image.negate();
  image = image.linear(1.2, -15).sharpen();
  if (angle) image = image.rotate(angle);
  await image.png().toFile(out);
  return out;
}

function scoreParse(parsed) {
  if (!parsed?.name) return 0;
  const low = `${parsed.rawText} ${parsed.name}`.toLowerCase();
  const known = PRODUCT_WORDS.some(([stem]) => low.includes(stem)) ? 10 : 0;
  const percent = fatPercent(parsed.name) ? 3 : 0;
  return known + percent + 1;
}

let workerPromise = null;

async function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = require('tesseract.js');
      const worker = await createWorker('rus+eng');
      // Настройки для лучшего сохранения пробелов и символов
      await worker.setParameters({
        preserve_interword_spaces: '1',
        tessedit_pageseg_mode: '6'  // Assume uniform block of text
      });
      return worker;
    })().catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

// Строки этикетки с координатами из Tesseract (bbox: y0/y1 — верх и низ строки)
function linesFromData(data) {
  const lines = [];
  for (const block of data?.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const text = String(line.text || '').trim();
        const bbox = line.bbox || {};
        if (text) lines.push({ text, top: bbox.y0 ?? 0, height: (bbox.y1 ?? 0) - (bbox.y0 ?? 0) });
      }
    }
  }
  return lines;
}

// Лицевое название: среди содержательных строк — самая высокая (крупный шрифт),
// при равенстве — верхняя. Кандидат чистится как nameLine; строки-обрывки
// («‘ити 80 …» — строчный мусор в начале) не участвуют
function pickTitleLine(lines) {
  const candidates = lines
    .map((line, index) => ({ ...line, index }))
    .map((line) => ({
      ...line,
      clean: line.text
        .split(/\s+/)
        .map((token) => token.replace(/^[^а-яёa-z0-9]+|[^а-яёa-z0-9%]+$/gi, ''))
        .filter((token) => token && !/^[^а-яёa-z]{1,3}$/.test(token) && !/^[а-яёa-z]$/.test(token) && !/^\d+$/.test(token))
        .join(' ')
        .trim()
    }))
    .filter((line) => {
      const letters = (line.clean.match(/[а-яё]/gi) || []).length;
      return letters >= 6 && !SKIP_LINE.test(line.clean) && !/^[а-яё]{1,3}\s/.test(line.clean) && !/^[a-z]/.test(line.clean) && !NAME_STOP.test(line.clean);
    });
  if (!candidates.length) return '';
  candidates.sort((a, b) => b.height - a.height || a.top - b.top);
  return candidates[0].clean;
}

async function readLabel(filePath) {
  const worker = await getWorker();
  const prepared = [];
  let best = parseLabel('');
  let score = 0;
  const run = async (angle, forceInvert = false) => {
    const image = await prepareImage(filePath, angle, forceInvert);
    prepared.push(image);
    const { data } = await worker.recognize(image, {}, { blocks: true, text: true });
    const lines = linesFromData(data);
    const titleLine = pickTitleLine(lines);
    const parsed = parseLabel(mergeHyphenBreaks(data?.text || ''), titleLine, lines.map((line) => line.text));
    if (scoreParse(parsed) > scoreParse(best)) best = parsed;
    return scoreParse(parsed);
  };
  try {
    for (const angle of [0, 90, 270]) {
      score = await run(angle);
      if (score >= 10) break;
    }
    if (score < 10) {
      // Тёмная этикетка или сложный ракурс: ещё одна попытка с инвертированным снимком
      await run(0, true);
    }
  } finally {
    for (const image of prepared) fs.unlink(image, () => {});
  }
  return best;
}

module.exports = { parseLabel, readLabel, typeNameOf, isReadableName, nameLookupKeys, fatPercent, recoverPercentSeparators, compositionLooksValid };
