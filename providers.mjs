// Список провайдеров. Лимиты сверены с официальными страницами 30.12.2026.
// kind: free  - бесплатный тариф, участвует в режиме «Авто»
//       own   - платный или пробный, используется только при явном выборе
//       local - модели на этом компьютере
// quota.scope: provider - общий лимит, model - отдельный на каждую модель

const NOT_CHAT = /embed|rerank|whisper|tts|orpheus|speech|audio|transcri|guard|safety|image|imagen|veo|lyria|live|robotics|moderation|dall-e|sora|realtime|clip|translate|diffusion|detector|nvr-|bge|solaria|decision|decider|gliner|retriever|ising|starcoder|computer-use|ocr/i;

const chatOnly = (m) => !NOT_CHAT.test(m.id);
const textOut = (m) => {
  const out = m.architecture?.output_modalities;
  return !out || (out.length === 1 && out[0] === 'text');
};

export const PROVIDERS = [
  // Работают сразу, без ключа
  {
    id: 'kilo', name: 'Kilo', kind: 'free', keyless: true, scope: 'model',
    base: 'https://api.kilo.ai/api/gateway', modelsUrl: 'https://api.kilo.ai/api/gateway/models',
    filter: (m) => m.isFree === true && textOut(m),
    keyUrl: 'https://app.kilo.ai', limit: 'Общий лимит на ваш IP, точная цифра не публикуется',
    trains: true,
  },
  {
    id: 'pollinations', name: 'Pollinations', kind: 'free', keyless: true, noKey: true,
    chatUrl: 'https://text.pollinations.ai/openai', modelsUrl: 'https://text.pollinations.ai/models',
    mapModel: (m) => ({ ...m, id: m.name }), filter: (m) => m.tier === 'anonymous',
    limit: 'Одна быстрая модель, по одному запросу за раз',
  },
  {
    id: 'llm7', name: 'LLM7', kind: 'free', keyless: true,
    base: 'https://api.llm7.io/v1',
    filter: (m) => m.tier !== 'pro' && !m.usage_based_only && m.model_type === 'chat',
    keyUrl: 'https://dash.llm7.io', limit: 'Небольшой запас токенов, часто исчерпан',
  },
  {
    id: 'ovh', name: 'OVHcloud', kind: 'free', keyless: true, noKey: true, scope: 'model',
    base: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', filter: chatOnly,
    limit: '2 запроса в минуту на модель, часто перегружен',
  },

  // Бесплатно, но нужен свой ключ
  {
    id: 'google', name: 'Google Gemini', kind: 'free', scope: 'model',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    mapModel: (m) => ({ ...m, id: m.id.replace(/^models\//, '') }),
    // Carbon и Neon на бесплатном тарифе недоступны
    filter: (m) => /flash|gemma|helium|hydrogen/.test(m.id) && chatOnly(m),
    keyUrl: 'https://aistudio.google.com/apikey',
    limit: 'Свой лимит у каждой модели, цифры видны в AI Studio', trains: true,
  },
  {
    id: 'groq', name: 'Groq', kind: 'free', scope: 'model',
    base: 'https://api.groq.com/openai/v1', filter: chatOnly,
    keyUrl: 'https://console.groq.com/keys',
    quota: { n: 100, per: 'day', scope: 'model' }, limit: '100 запросов в день и 10 в минуту на модель',
  },
  {
    id: 'openrouter', name: 'OpenRouter', kind: 'free', scope: 'model',
    base: 'https://openrouter.ai/api/v1',
    filter: (m) => Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0 && textOut(m),
    verifyUrl: 'https://openrouter.ai/api/v1/key',
    keyUrl: 'https://openrouter.ai/settings/keys',
    quota: { n: 50, per: 'day', scope: 'provider' },
    limit: '50 запросов в день и 20 в минуту; 1000 в день после покупки кредитов на $10', trains: true,
  },
  {
    id: 'nvidia', name: 'NVIDIA NIM', kind: 'free',
    base: 'https://integrate.api.nvidia.com/v1', filter: chatOnly, publicModels: true,
    keyUrl: 'https://build.nvidia.com', limit: 'Бесплатно для разработки и проб, цифра не публикуется',
  },
  {
    id: 'zai', name: 'Z.ai (GLM)', kind: 'free',
    base: 'https://api.z.ai/api/paas/v4',
    // Только модели, у которых бесплатны и вход, и выход
    verifyModel: 'glm-4.7-flash',
    models: ['glm-4.7-flash', 'glm-4.5-flash', 'glm-4.6v-flash'],
    keyUrl: 'https://z.ai/manage-apikey/apikey-list', limit: 'Модели Flash бесплатны, цифра не публикуется',
  },
  {
    id: 'cohere', name: 'Cohere', kind: 'free',
    base: 'https://api.cohere.ai/compatibility/v1', filter: (m) => /command|north|aya/i.test(m.id) && chatOnly(m),
    keyUrl: 'https://dashboard.cohere.com/api-keys',
    quota: { n: 1000, per: 'month', scope: 'provider' }, limit: '1000 запросов в месяц и 20 в минуту',
  },
  {
    id: 'cloudflare', name: 'Cloudflare', kind: 'free', needsAccount: true,
    base: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1',
    modelsUrl: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/models/search?task=Text%20Generation&per_page=100',
    mapModel: (m) => ({ id: m.name }), filter: chatOnly,
    keyUrl: 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai', limit: '10 000 нейронов в день',
  },

  {
    id: 'agnes', name: 'Agnes AI', kind: 'free',
    base: 'https://apihub.agnes-ai.com/v1', models: ['agnes-3.0-flash'], verifyModel: 'agnes-3.0-flash',
    keyUrl: 'https://platform.agnes-ai.com', limit: 'Чат и рисование до 4K бесплатно, пока идёт акция',
  },
  {
    id: 'requesty', name: 'Requesty', kind: 'free',
    base: 'https://router.requesty.ai/v1', publicModels: true,
    filter: (m) => Number(m.input_price) === 0 && Number(m.output_price) === 0 && chatOnly(m), verifyModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    keyUrl: 'https://app.requesty.ai/api-keys', quota: { n: 200, per: 'day', scope: 'provider' }, limit: '200 запросов в день и 20 в минуту',
  },
  {
    id: 'sealion', name: 'SEA-LION', kind: 'free',
    base: 'https://api.sea-lion.ai/v1', filter: chatOnly,
    keyUrl: 'https://playground.sea-lion.ai', limit: '10 запросов в минуту, лаборатория AI Singapore',
  },

  // Свой платный или пробный ключ
  { id: 'openai', name: 'OpenAI (ChatGPT)', kind: 'own', base: 'https://api.openai.com/v1', filter: (m) => /^(gpt|o\d|chatgpt)/.test(m.id) && chatOnly(m), keyUrl: 'https://platform.openai.com/api-keys', limit: 'Платно, отдельно от подписки ChatGPT' },
  { id: 'anthropic', name: 'Anthropic (Claude)', kind: 'own', base: 'https://api.anthropic.com/v1', headers: (k) => ({ 'x-api-key': k, 'anthropic-version': '2023-06-01' }), keyUrl: 'https://platform.claude.com/settings/keys', limit: 'Платно, отдельно от подписки Claude' },
  { id: 'xai', name: 'xAI (Grok)', kind: 'own', base: 'https://api.x.ai/v1', filter: chatOnly, keyUrl: 'https://console.x.ai', limit: 'Платно' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'own', base: 'https://api.deepseek.com/v1', keyUrl: 'https://platform.deepseek.com/api_keys', limit: 'Платно' },
  { id: 'mistral', name: 'Mistral', kind: 'own', base: 'https://api.mistral.ai/v1', filter: chatOnly, keyUrl: 'https://console.mistral.ai/api-keys', limit: 'Платно: бесплатный режим больше не включает API' },
  { id: 'cerebras', name: 'Cerebras', kind: 'own', base: 'https://api.cerebras.ai/v1', keyUrl: 'https://cloud.cerebras.ai', limit: 'Пробные $5 на 30 дней, нужна карта' },
  { id: 'vercel', name: 'Vercel AI Gateway', kind: 'own', base: 'https://ai-gateway.vercel.sh/v1', filter: (m) => m.type === 'language', publicModels: true, keyUrl: 'https://vercel.com/dashboard/ai', limit: 'Каждый месяц $5 в подарок на часть моделей' },
  { id: 'huggingface', name: 'Hugging Face', kind: 'own', base: 'https://router.huggingface.co/v1', publicModels: true, keyUrl: 'https://huggingface.co/settings/tokens', limit: 'Платно: нужны кредиты или PRO' },
  { id: 'custom', name: 'Свой сервер', kind: 'own', needsBase: true, limit: 'Любой адрес, совместимый с OpenAI API' },

  // На этом компьютере
  { id: 'ollama', name: 'На компьютере', kind: 'local', keyless: true, noKey: true, base: 'http://127.0.0.1:11434/v1', keyUrl: 'https://ollama.com/download', limit: 'Без лимитов, работает на вашем железе' },
  { id: 'lmstudio', name: 'LM Studio', kind: 'local', keyless: true, noKey: true, base: 'http://127.0.0.1:1234/v1', filter: chatOnly, keyUrl: 'https://lmstudio.ai', limit: 'Без лимитов, работает на вашем железе' },
];

// Кто понимает картинки. Используется в «Авто», когда к вопросу приложено фото.
export const AUTO_VISION = [
  ['google', /^gemini-3\.8-flash$/],
  ['google', /^gemini-3\.5-flash-lite$/],
  ['openrouter', /^google\/gemma-4-31b/],
  ['openrouter', /nemotron.*vl/],
  ['kilo', /^particle-ai/],
  ['kilo', /nemotron.*vl/],
  ['ollama', /^bonsai-2|^qwen3\.5|^gemma4|^ministral/],
];

// Порядок режима «Авто»: сверху вниз, пока кто-нибудь не ответит.
export const AUTO = [
  ['google', /^gemini-3\.8-flash$/],
  ['openrouter', /^z-ai\/glm.*:free$/],
  ['nvidia', /nemotron.*ultra/],
  ['groq', /gpt-oss-120b/],
  ['openrouter', /nemotron.*ultra/],
  ['google', /^gemini-3\.5-flash-lite$/],
  ['cloudflare', /glm-5|gpt-oss-120b/],
  ['groq', /qwen/],
  ['zai', /glm-4\.7-flash/],
  ['google', /^gemini-3\.6-flash$/],
  ['agnes', /./],
  ['requesty', /nemotron.*ultra/],
  ['cohere', /command-a/],
  ['sealion', /./],
  ['nvidia', /kimi|qwen/],
  ['cloudflare', /llama-3\.3-70b/],
  ['openrouter', /^openrouter\/free$/],
  ['kilo', /^kilo-auto\/free$/],
  ['kilo', /nemotron.*super|particle/],
  ['pollinations', /./],
  ['ollama', /^bonsai-2:(27|9)b|^gemma4:12b|^qwen3\.5:(9|4)b/],
  ['ollama', /./],
  ['llm7', /gemma|gpt-oss/],
  ['ovh', /gpt-oss-120b|llama/i],
];
