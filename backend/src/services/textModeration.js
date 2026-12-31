const PROFANITY_STEMS = ['хуй', 'хуя', 'хуе', 'хуи', 'пизд', 'ебан', 'ебат', 'ебал', 'ебло', 'пидор', 'пидар', 'мудак', 'мудил', 'гандон', 'fuck', 'shit', 'bitch'];
const PROFANITY_EXACT = ['бля', 'блять', 'блядь', 'сука', 'суки', 'нахуй'];

const FOOD_STEMS = [
  'суп', 'салат', 'вкус', 'порц', 'грамм', 'кефир', 'молок', 'завтрак', 'обед', 'ужин',
  'рецепт', 'блюд', 'готов', 'жари', 'вари', 'печ', 'духов', 'соль', 'сахар', 'мяс',
  'куриц', 'рыб', 'овощ', 'фрукт', 'каш', 'греч', 'рис', 'яйц', 'сыр', 'хлеб', 'масл',
  'чай', 'кофе', 'сок', 'творог', 'йогурт', 'картоф', 'морков', 'лук', 'чеснок', 'перец',
  'томат', 'помидор', 'огурец', 'капуст', 'яблок', 'банан', 'овсян', 'макарон', 'фарш',
  'говяд', 'свинин', 'индейк', 'брокколи', 'тыкв', 'кабач', 'сметан', 'сливк', 'вода',
  'рекоменд', 'понрав', 'сытн', 'нежн', 'свеж', 'порци'
];

function normalizeToken(word) {
  return String(word || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/@/g, 'а')
    .replace(/0/g, 'о')
    .replace(/1/g, 'и')
    .replace(/(.)\1{2,}/g, '$1$1');
}

function tokensOf(text) {
  return String(text || '')
    .split(/[^a-zа-яё0-9@]+/i)
    .map(normalizeToken)
    .filter((token) => token.length >= 2);
}

function hasProfanity(tokens) {
  return tokens.some((token) => (
    PROFANITY_EXACT.includes(token)
    || PROFANITY_STEMS.some((stem) => token === stem || token.startsWith(stem))
  ));
}

function hasFood(tokens) {
  return tokens.some((token) => FOOD_STEMS.some((stem) => token.startsWith(stem)));
}

function spamReason(text, tokens, kind) {
  const raw = String(text || '').toLowerCase();
  if (/https?:\/\//i.test(raw) || raw.includes('www.') || raw.includes('t.me')) return 'похоже на спам: ссылка';
  if (/телеграм|telegram|подпишись|подписк|заработок|купить курс/.test(raw)) return 'похоже на спам';
  const counts = new Map();
  for (const token of tokens) {
    if (token.length < 4) continue;
    counts.set(token, (counts.get(token) || 0) + 1);
    if (counts.get(token) >= 4) return 'похоже на спам: повтор одного слова';
  }
  if (kind === 'review' && tokens.length < 2) return 'слишком короткий отзыв';
  return '';
}

function layerA(text, kind) {
  const tokens = tokensOf(text);
  if (hasProfanity(tokens)) return { ok: false, reason: 'мат', source: 'filter' };
  const spam = spamReason(text, tokens, kind);
  if (spam) return { ok: false, reason: spam, source: 'filter' };
  if (!hasFood(tokens) && (kind === 'recipe' || tokens.length >= 8)) {
    return { ok: false, reason: 'не про рецепт', source: 'filter' };
  }
  return { ok: true, source: 'filter' };
}

async function checkOpenAi(text) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch('https://api.openai.com/v1/moderations', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'omni-moderation-latest',
        input: String(text || '').slice(0, 4000)
      })
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (data.results?.[0]?.flagged) {
      return { ok: false, reason: 'текст не прошёл автоматическую проверку', source: 'openai' };
    }
    return { ok: true, source: 'openai' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function checkText(text, kind = 'review') {
  const local = layerA(text, kind);
  if (!local.ok) return local;
  const remote = await checkOpenAi(text);
  if (remote && !remote.ok) return remote;
  return { ok: true, source: remote?.source || 'filter' };
}

async function check_text_moderation(text) {
  const result = await checkText(text, 'review');
  return result.ok;
}

module.exports = { checkText, check_text_moderation, layerA };
