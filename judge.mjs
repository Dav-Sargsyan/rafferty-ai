// Насколько вопрос серьёзный. От этого зависит, сколько ждать сильную модель и кого вообще подпускать.
// 0 - пустяк, важна скорость; 1 - обычный вопрос; 2 - сложная задача, слабым её не отдаём.

const CODE = /```|<\/?[a-z][\w-]*>|\b(function|class|const|import|def|return|select .+ from|npm|pip|git|regex|html|css|javascript|typescript|python|java|kotlin|swift|golang|rust|php|sql|c\+\+|c#|react|vue|node\.?js|docker|api|json|bug|refactor|stack ?trace|exception|code|scripts?|programs?|websites?|web ?apps?|landing page|(telegram|discord) bot|algorithms?|scraper|parser)\b|(^|[^а-яё])(код|кода|коде|кодом|скрипт\S*|программ(у|ку|ы)|функци[юяи]|сайт|лендинг|бот|бота|верстк\S*|парсер\S*|алгоритм\S*|баг|бага|запрос к базе|питон\S*|джаваскрипт\S*|приложени[ея])(?![а-яё])/i;
const MAKE = /(^|[^а-яё])(напиши|сделай|создай|разработай|доработай|добавь|исправь|почини|перепиши|оптимизируй|сверстай|собери|запрограммируй|отладь)(те)?(?![а-яё])|\b(write|build|create|implement|fix|debug|refactor|optimi[sz]e|develop|make|rewrite|add)\b/i;
const DEEP = /(^|[^а-яё])(реши|решить|докажи\S*|рассчита\S*|вычисли\S*|проанализир\S*|анализ|сравни\S*|спроектир\S*|разбери\S*|обоснуй\S*|оцени|выведи формулу|уравнени\S*|интеграл\S*|производн\S*|теорем\S*|вероятност\S*|стратеги\S*|бизнес-план\S*|договор\S*|диагноз\S*|курсов\S*|диплом\S*|реферат\S*|эссе|стать[юия]|сценари[йя]|пошагов\S*|подробно|задач[аиу] по)(?![а-яё])|\b(prove|solve|calculate|analy[sz]e|compare|design|essay|theorem|integral|derivative|step by step|in detail|strateg(y|ies)|equations?|probability|business plan|contracts?|diagnos\w+|term paper|thesis|article|screenplay|justify|evaluate|derive|thorough(ly)?)\b|[∫∑√≤≥]|\d\s*[\^*/]\s*\d|\b[a-z]\s*=\s*[-\d(]/i;
const SMALL = /^\s*(прив\S*|здравствуй\S*|хай|ку|йо|добр\S+ (утр|ден|дня|вечер)\S*|как (дела|ты|жизнь)|спасибо\S*|спс|пасиб\S*|ок\S*|окей|понял\S*|ясно|да|нет|ага|угу|пока|круто|класс|супер|hi|hello|hey|good (morning|afternoon|evening|night)|how are you|what['’]?s up|thanks?( you)?|ok(ay)?|yes|yep|no|nope|cool|great|nice|got it|bye)[\s!.,?)(]*(\S+[\s!.,?)]*){0,3}$/i;
const QUICK = /^\s*(переведи|перевод|как (будет|пишется|переводится|сказать)|что значит|что такое|кто так(ой|ая|ие)|сколько будет|столица|translate|what is|what['’]s|who (is|was)|who['’]s|how do you (say|spell)|what does|how much is|the capital of|define)(?![а-яё])/i;

const textOf = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((x) => x.text || '').join('\n'));
function one(text) {
  const t = text.trim();
  const code = CODE.test(t);
  if (SMALL.test(t) && t.length < 60) return { level: 0, code: false };
  if ((code && MAKE.test(t)) || /```/.test(t) || DEEP.test(t) || t.length > 700) return { level: 2, code };
  if (QUICK.test(t) && t.length < 90) return { level: 0, code };
  return { level: 1, code };
}

export function judge(messages) {
  const asks = messages.filter((m) => m.role === 'user').map(textOf).filter((t) => t.trim() && !/^(\(a screenshot was here\)|Screenshot:)/.test(t));
  if (!asks.length) return { level: 1, code: false };
  const now = one(asks.at(-1));
  // «А теперь короче» или «не работает» продолжают прежнюю задачу, значит и сложность прежняя
  if (now.level === 1 && asks.length > 1 && asks.at(-1).trim().length < 80) { const was = one(asks.at(-2)); if (was.level > now.level) return was; }
  return now;
}

// floor - какую долю от силы лучшей доступной модели надо иметь, чтобы отвечать первой
// hold - сколько всего даём сильной на первое слово, extra - сколько из них можно ждать, когда ответ попроще уже готов.
// Мера - обычное ожидание перед тем, как спросить следующую (4 секунды)
export const RULES = [{ floor: 0.3, hold: 0.5, extra: 0.25 }, { floor: 0.45, hold: 2.5, extra: 0.75 }, { floor: 0.6, hold: 6, extra: 3 }];
