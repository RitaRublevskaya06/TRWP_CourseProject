// Постобработка сырого текста этикетки через ИИ (OpenAI-совместимый провайдер).
// По умолчанию Pollinations (безключевой тариф); GROQ_BASE_URL переключает провайдера
// (Groq / DeepSeek / OpenRouter — GROQ_API_KEY через запятую, перебор по очереди).
// Если все попытки не удались — возвращаем null и работаем только
// алгоритмическими фильтрами (см. labelOcr.js).

const SYSTEM_PROMPT = [
  'Ты — парсер продуктов. Очисти этот текст от мусора OCR (случайные английские буквы, обрывки слов, символы).',
  'Верни строго JSON: {"name": "название продукта", "composition": "состав через запятую"}.',
  'Название — короткое (1–4 слова), состав — нормальный читаемый русский текст, только реальные ингредиенты.',
  'Если текст — полный мусор или название/состав извлечь нельзя, верни пустые строки.'
].join(' ');

// Бесплатный алиас Pollinations ротируется на их стороне — пробуем по очереди
const MODEL_ALIASES = ['openai-gpt-5-nano', 'openai-fast', 'openai'];

function apiKeys() {
  return String(process.env.GROQ_API_KEY || '')
    .split(/[,\s]+/)
    .map((key) => key.trim())
    .filter(Boolean);
}

// Любой OpenAI-совместимый сервис: Pollinations по умолчанию,
// Groq / DeepSeek / OpenRouter — через GROQ_BASE_URL
function baseUrl() {
  return (String(process.env.GROQ_BASE_URL || '').trim() || 'https://text.pollinations.ai/openai').replace(/\/+$/, '');
}

function modelAliases() {
  const configured = String(process.env.GROQ_MODEL || '').trim();
  const list = configured ? [configured] : [];
  for (const alias of MODEL_ALIASES) {
    if (!list.includes(alias)) list.push(alias);
  }
  return list;
}

// Один вызов провайдера. Возвращает { status, ok, data } — null при сети/таймауте.
async function callOnce(model, text, useAuthHeader) {
  const key = String(process.env.GROQ_API_KEY || '').split(/[,\s]+/).filter(Boolean)[0] || '';
  const headers = { 'Content-Type': 'application/json' };
  // Невалидный Bearer у безключевого тарифа добавляет отказы — шлём только если попросят
  if (useAuthHeader && key) headers.Authorization = `Bearer ${key}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${baseUrl()}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 400,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text.slice(0, 3000) }
        ]
      })
    });
    const data = response.ok ? await response.json().catch(() => null) : null;
    return { status: response.status, ok: response.ok, data };
  } catch (error) {
    return { status: 0, ok: false, data: null }; // сеть/таймаут
  } finally {
    clearTimeout(timer);
  }
}

// Антигаллюцинация: минимум 60% слов ответа ИИ должны встречаться в исходном тексте OCR.
// Модели любят «додумать» состав («вода подготовленная, компонент осмотический…») — такое отбрасываем.
function wordsInText(str, text) {
  const raw = String(text || '').toLowerCase();
  const words = String(str || '').toLowerCase().match(/[а-яё]{3,}/gi) || [];
  if (!words.length) return true;
  const found = words.filter((word) => raw.includes(word)).length;
  return found / words.length >= 0.6;
}

// Ответ { name, composition } или null (мусор/недоступно) — алгоритмические фильтры как раньше
async function refineLabelWithGroq(rawText) {
  const text = String(rawText || '').trim();
  if (text.length < 20) return null;

  for (const model of modelAliases()) {
    // 1) с Bearer, если ключ есть; 2) без заголовка, если провайдер его отверг (401/403)
    let attempt = await callOnce(model, text, true);
    if (attempt.status === 401 || attempt.status === 403) attempt = await callOnce(model, text, false);
    if (!attempt.ok) {
      // Лимит бесплатного тарифа общий на сеть/IP — смена алиаса не поможет, отдаём null сразу
      if (attempt.status === 402 || attempt.status === 429) break;
      continue; // другой сбой — пробуем следующий алиас
    }
    const content = attempt.data?.choices?.[0]?.message?.content || '';
    const match = content.match(/\{[\s\S]*\}/);
    let parsed;
    try {
      parsed = JSON.parse(match ? match[0] : content);
    } catch (error) {
      continue; // ответ не JSON — следующий алиас
    }
    let name = String(parsed.name || '').trim().slice(0, 150);
    let composition = String(parsed.composition || '').trim().slice(0, 280);
    // Антигаллюцинация: отсекаем выдуманный текст — всё, чего нет в исходном OCR
    if (name && !wordsInText(name, text)) name = '';
    if (composition) {
      const cyrWords = (composition.toLowerCase().match(/[а-яё]{3,}/g) || []).length;
      if (cyrWords < 2 || !wordsInText(composition, text)) composition = '';
    }
    if (name || composition) return { name, composition };
  }
  return null; // все алиасы/ключи не сработали — молча откат на алгоритмику
}

module.exports = { refineLabelWithGroq };
