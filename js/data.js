/* ==========================================================================
   data.js — ВСЕ тексты, цены, товары и настройки сцены dargo в одном месте.

   Как это работает:
   • В разметке у элементов стоит атрибут data-text="путь.к.полю",
     например data-text="hero.slogan". ui.js подставляет сюда значение.
   • В строках можно писать шаблоны цен: {packagingPremium} → «1 200 ₽»,
     {commissionPercent} → «20 %», {packagingBasic} (цена 0) → «бесплатно».
     Ключи берутся из блока prices.
   • *звёздочки* выделяют слово акцентным цветом: «а готовый *подарок*».
   • Атрибут data-price="packagingPremium" выводит просто отформатированную цену.

   Подключается ПЕРВЫМ из наших скриптов на КАЖДОЙ странице сайта:
     index.html        — главная: 3D-коробка, распаковка, «Как это работает»
     collections.html  — «Подборки»: каталог вещей, которые можно купить (products)
     collection.html   — одно направление: collection.html?c=story (id из directions.items)
     quiz.html         — анкета в отдельном «окне»; в конце — подходящие вещи
     packaging.html    — упаковка и 3D-примерочная
     business.html, faq.html — разделы
   Каждая страница грузит только свои скрипты — поэтому всё открывается быстро.
   ========================================================================== */

window.DARGO = {

  /* ---------- Бренд ---------- */
  brand: {
    name: 'dargo',
    logo: 'dargo',            // надпись в логотипе (шрифт «как пером» — Pinyon Script)
    tagline: 'Не список идей, а готовый упакованный подарок у получателя'
  },

  /* ---------- Цены (числа, ₽ / %) — как в бизнес-плане и финансовой модели ---------- */
  prices: {
    commissionPercent: 20,   // комиссия сервиса от стоимости подарка (без минимальной суммы)
    packagingBasic: 0,       // базовая упаковка — входит в каждый заказ
    packagingPremium: 1200,  // премиальная упаковка ручной работы (её выбирает примерно каждый пятый)
    deliveryFrom: 350,       // доставка курьером по городу, от
    budgetFrom: 1500         // минимальный бюджет подарка
  },

  /* ---------- Меню ----------
     У каждого раздела — своя страница. «Как это работает» живёт на главной
     (это 3D-история коробки): ссылка «#how» на других страницах сама
     превратится в «index.html#how». page — какой пункт подсветить.
     Анкета в шапке — отдельной кнопкой справа (ui.cta), поэтому в списке шапки
     её нет (footerOnly: только в подвале). */
  nav: [
    { href: '#how',             label: 'Как это работает', page: 'how' },
    { href: 'collections.html', label: 'Подборки',         page: 'collections' },
    { href: 'packaging.html',   label: 'Упаковка',         page: 'packaging' },
    { href: 'business.html',    label: 'Бизнесу',          page: 'business' },
    { href: 'faq.html',         label: 'Вопросы',          page: 'faq' },
    { href: 'quiz.html',        label: 'Анкета',           page: 'quiz', footerOnly: true }
  ],

  /* ---------- Общие подписи ---------- */
  ui: {
    cta: 'Пройти анкету',          // кнопка справа в шапке
    free: 'бесплатно',             // так в текстах выводится цена 0 (например, {packagingBasic})
    cursorOpen: 'Открыть',
    cursorUnbox: 'Распаковать',
    toHome: 'На главную',
    soon: 'Скоро здесь',           // пустой слот товара
    slot: 'Место для подарка',
    buy: 'Купить'
  },

  /* ---------- Прелоадер ---------- */
  preloader: {
    text: 'Завязываем ленту…'
  },

  /* ---------- Первый экран ---------- */
  hero: {
    eyebrow: 'Сервис готовых подарков',
    // Каждая строка — отдельная линия заголовка (анимируется по буквам)
    title: ['Не список идей,', 'а готовый', '*подарок*'],
    slogan: 'Подберём по короткой анкете, купим, бережно упакуем и привезём получателю. Вам останется только услышать «спасибо».',
    cta: 'Подобрать подарок',
    secondary: 'Открыть подборки',
    chips: [
      'Базовая упаковка — {packagingBasic}',
      'Доставка от 1 дня',
      'Фото вручения'
    ],
    scrollHint: 'Листайте',
    boxHint: 'Нажмите на коробку — распакуем вместе',
    boxHintTouch: 'Нажмите на коробку — распакуем вместе',
    boxLabel: 'Распаковать коробку: внутри четыре направления подарков'
  },

  /* ---------- Распаковка коробки на главной ----------
     Клик по коробке → экран темнеет, крышка улетает, стенки раскладываются,
     коробка выезжает в центр. Внутри 4 отделения.
     slots — какие направления лежат в отделениях (id из directions.items), по порядку:
     дальнее левое, дальнее правое, ближнее левое, ближнее правое.
     Слева вверху — текст: сначала общий (eyebrow, title, lead, words), а при наведении
     на отделение — его описание из details (title пишется «пером», поэтому короткий). */
  unbox: {
    eyebrow: 'Распаковка',
    title: 'Загляните внутрь',
    lead: 'Четыре отделения — четыре настроения. Наведите на любое — подсветим и расскажем, нажмите — покажем вещи.',
    leadTouch: 'Четыре отделения — четыре настроения. Коснитесь любого — подсветим его и покажем вещи внутри.',
    words: ['рассмотрите', 'выберите', 'откройте'],
    slotLabel: 'Отделение',
    slots: ['story', 'hobby', 'events', 'local'],
    details: {
      story: {
        title: 'Подарки с историей',
        lead: 'То, что хранят годами: письма, снимки и вещи, в которых живёт ваша общая память.',
        words: ['память', 'тепло', 'навсегда']
      },
      hobby: {
        title: 'Новое увлечение',
        lead: 'Первый скетчбук, первая палитра, первый клубок — подарок, с которого начинается страсть.',
        words: ['вдохновение', 'смелость', 'начало']
      },
      events: {
        title: 'Жизненные события',
        lead: 'Новый дом, первая работа, пушистый друг — вещи, которые делают важный день ещё теплее.',
        words: ['перемены', 'уют', 'гордость']
      },
      local: {
        title: 'Местные мастера',
        lead: 'Керамика, свечи и мыло ручной работы — в каждой вещи чувствуется тепло рук мастера.',
        words: ['ремесло', 'душа', 'неповторимость']
      }
    },
    open: 'Смотреть',              // подпись курсора над отделением
    openSlot: 'Посмотреть вещи',
    // Полка с вещами: выезжает снизу по клику на отделение.
    // Вещи берутся из products (у товара в dirs — id отделения из slots)
    shelf: {
      eyebrow: 'вещи внутри',
      count: ['вещь', 'вещи', 'вещей'],         // 1 вещь, 2 вещи, 5 вещей
      empty: 'Вещи скоро появятся — места уже ждут',
      slots: 4,                                 // сколько пустых ячеек, пока вещей нет
      all: 'Вся подборка',
      close: 'Скрыть вещи'
    },
    all: 'Все подборки',
    close: 'Собрать коробку'
  },

  /* ---------- «Как это работает»: 4 шага сторителлинга ----------
     Порядок шагов = порядок состояний коробки в scroll.js → initHow():
     0 — коробка делает оборот, 1 — меняются цвета коробки и ленты,
     2 — открывается крышка и поднимается открытка, 3 — коробка закрывается и «уезжает». */
  how: {
    eyebrow: 'Как это работает',
    title: 'Четыре шага до улыбки'
  },
  steps: [
    {
      num: '01',
      title: 'Анкета',
      text: 'Расскажите о получателе: возраст, увлечения, повод и бюджет. Пять вопросов — и понятно, что его по-настоящему порадует.',
      note: '≈ 2 минуты'
    },
    {
      num: '02',
      title: 'Варианты',
      text: 'Сразу после анкеты показываем вещи, которые подойдут именно этому человеку. Выбираете ту, что откликается.',
      note: 'Сразу после анкеты'
    },
    {
      num: '03',
      title: 'Упаковка',
      text: 'Покупаем подарок и упаковываем: плотная коробка, атласная лента, открытка с вашими словами.',
      note: 'Фото коробки до отправки'
    },
    {
      num: '04',
      title: 'Доставка',
      text: 'Курьер вручает подарок лично в удобное время, а вам приходит фото момента вручения.',
      note: 'От одного дня по городу'
    }
  ],

  /* ---------- Бегущая строка ---------- */
  marquee: [
    'день рождения', '8 марта', 'юбилей', 'свадьба', 'новый год',
    '23 февраля', 'выпускной', 'новоселье', 'рождение малыша',
    'годовщина', 'первая работа', 'просто так'
  ],

  /* ---------- НАПРАВЛЕНИЯ ПОДАРКОВ (5 штук) ----------
     Живут в 3D-коробке на главной (4 отделения), в блоке «Направления» на главной
     и на своих страницах collection.html?c=story. В каталоге «Подборки» их нет.
     Картинки лежат в /img. Замените файл с тем же именем — и фото обновится. */
  directions: {
    eyebrow: 'Направление',
    forWhoLabel: 'Для кого',
    whyLabel: 'Чем интересно',
    cta: 'Подобрать в анкете',
    // Страница направления (collection.html?c=…)
    page: {
      back: 'Все направления',
      backHref: 'index.html#catalog',
      productsEyebrow: 'Вещи направления',
      productsTitle: 'Что можно *подарить*',
      productsEmpty: 'Вещи этого направления скоро появятся. Места для них уже готовы.',
      quizTitle: 'Подберём под *человека*',
      quizText: 'Пять вопросов о получателе — и анкета сразу покажет вещи, которые ему подойдут.',
      prev: 'Предыдущее',
      next: 'Следующее'
    },
    items: [
      {
        id: 'story',
        color: '#A85A43',
        num: '01',
        title: 'Подарки с историей',
        short: 'С историей',
        text: 'Наборы, основанные на общих воспоминаниях: фотографии, небольшие памятные вещи, письма, тематические предметы.',
        forWho: 'Друзья, пары, родственники.',
        why: 'Акцент не на стоимости товара, а на личном смысле подарка.',
        tags: ['фотографии', 'письма', 'памятные вещи'],
        image: 'img/collection-story.jpg',
        alt: 'Деревянная шкатулка с фотографиями, письмами и памятными вещами'
      },
      {
        id: 'hobby',
        color: '#5E6B57',
        num: '02',
        title: 'Подарки для начала нового увлечения',
        short: 'Новое увлечение',
        text: 'Готовые наборы для тех, кто хочет попробовать рисование, фотографию, кулинарию, рукоделие или другое хобби.',
        forWho: 'Люди, которые хотят попробовать что-то новое.',
        why: 'Подарок не просто вещь, а возможность начать заниматься чем-то интересным.',
        tags: ['рисование', 'кулинария', 'рукоделие'],
        image: 'img/collection-hobby.jpg',
        alt: 'Набор для акварели: скетчбук, кисти и краски в коробке'
      },
      {
        id: 'events',
        color: '#6B4148',
        num: '03',
        title: 'Подарки под жизненные события',
        short: 'Жизненные события',
        text: 'Специальные наборы для переезда, поступления в университет, первой работы, окончания учёбы или появления домашнего питомца.',
        forWho: 'Люди, которые хотят поздравить с важным событием.',
        why: 'Подбор идёт от конкретной жизненной ситуации, а не только от возраста и увлечений.',
        tags: ['переезд', 'первая работа', 'питомец'],
        image: 'img/collection-events.jpg',
        alt: 'Корзина к новоселью: живые цветы, свеча, полотенце и табличка «Home Sweet Home»'
      },
      {
        id: 'local',
        color: '#B8925A',
        num: '04',
        title: 'Подарки от небольших местных производителей',
        short: 'Местные мастера',
        text: 'Подборки изделий небольших мастерских, локальных брендов и авторов.',
        forWho: 'Люди, которым хочется дарить необычные вещи и поддерживать небольшие проекты.',
        why: 'Можно развивать партнёрства с небольшими производителями.',
        tags: ['керамика', 'свечи', 'ручная работа'],
        image: 'img/collection-local.jpg',
        alt: 'Крафтовая коробка с керамическими стаканами, свечой и мылом ручной работы'
      },
      {
        id: 'care',
        color: '#3A2A22',
        num: '05',
        title: 'Подарки с учётом ограничений и предпочтений',
        short: 'С заботой о деталях',
        text: 'Подбор не только по интересам, но и по тому, чего человек не любит, что ему не подходит и какие вещи он точно не хочет получать.',
        forWho: 'Люди, которые хотят избежать неуместных подарков.',
        why: 'Внимание к ограничениям получателя, а не только к его увлечениям.',
        tags: ['аллергии', 'стоп-лист', 'деликатность'],
        image: 'img/collection-care.jpg',
        alt: 'Коробка с зелёным блокнотом, кружкой, тёплыми носками и чаем, перевязанная лентой'
      }
    ]
  },

  /* ---------- Главная: разделы сайта (карточки-ссылки на страницы) ---------- */
  sections: {
    eyebrow: 'Разделы',
    title: 'Всё, что нужно для *подарка*',
    lead: 'Каждый раздел — на своей странице: открывается мгновенно, без лишней загрузки.',
    items: [
      { href: 'quiz.html', num: '01', title: 'Анкета', text: 'Пять вопросов о получателе — и сразу подходящие вещи.', dark: true },
      { href: 'collections.html', num: '02', title: 'Подборки', text: 'Вещи, которые можно купить и подарить.' },
      { href: 'packaging.html', num: '03', title: 'Упаковка', text: 'Базовая коробка или премиальная ручной работы: пять форм и 32 цвета.' },
      { href: 'business.html', num: '04', title: 'Бизнесу', text: 'Подарки для команды и клиентов: по списку адресов, с логотипом на упаковке.' },
      { href: 'faq.html', num: '05', title: 'Вопросы', text: 'Цены, сроки, доставка и всё остальное.' }
    ],
    // Блок «Направления» на главной (#catalog): пять идей, каждая ведёт на свою страницу
    catalog: {
      eyebrow: 'Направления',
      title: 'Пять направлений подарков',
      lead: 'Пять идей, от которых начинается подбор. В каждом — свои вещи.',
      button: 'Смотреть подборки'
    }
  },

  /* ---------- ПОДБОРКИ: каталог вещей (collections.html) ---------- */
  catalog: {
    eyebrow: 'Подборки',
    title: ['Вещи, которые', 'хочется *дарить*'],
    lead: 'Здесь собраны вещи, которые можно купить и подарить. Каталог пополняется — места для новых вещей уже готовы.',
    count: 'вещей в каталоге',
    all: 'Все',
    sort: 'Сортировка',
    sortOptions: [['', 'Сначала новые'], ['cheap', 'Сначала дешевле'], ['expensive', 'Сначала дороже']],
    empty: 'Каталог пополняется: скоро здесь появятся вещи.',
    emptySlots: 8,               // сколько пустых мест показывать, пока товаров нет
    final: {
      eyebrow: 'Не знаете, что выбрать?',
      title: 'Анкета подберёт *за минуту*',
      text: 'Пять вопросов о человеке — и сразу увидите вещи, которые ему подойдут.',
      button: 'Пройти анкету'
    }
  },

  /* ---------- ТОВАРЫ ----------
     Добавляйте вещи сюда — они сразу появятся в «Подборках», на страницах
     направлений, на полке распакованной коробки на главной (по полю dirs)
     и в итогах анкеты. Пока список пуст, везде видны пустые слоты.
     Поля (обязательные — id, name, price):
       id: 'mug-1'                    — уникальный код
       name: 'Кружка ручной работы'   — название
       price: 1900                    — цена, ₽ (число)
       image: 'img/products/mug.jpg'  — фото (положите файл в папку img/products)
       note: 'Керамика, 350 мл'       — короткое описание
       category: 'Для дома'           — категория: станет фильтром в «Подборках»
       dirs: ['local', 'hobby']       — направления (id из directions.items)
       interests: ['home', 'cooking'] — увлечения из анкеты (id вариантов вопроса interests:
                                        toys, books, craft, cooking, sport, games, science, travel,
                                        home, garden, music, tech, nature, beauty, health, fashion)
       who: ['parent', 'friend']      — кому подходит (id вариантов вопроса who:
                                        partner, parent, friend, colleague, child, teen, elder)
       ages: ['3-6', '7-11']          — для какого возраста (id вариантов вопроса age);
                                        не указан — для любого. Не подходит по возрасту — не покажем
       occasions: ['move']            — поводы (id вариантов вопроса occasion)
       url: 'https://…'               — ссылка «Купить» (откроется в новой вкладке)
     Пример:
       { id: 'mug-1', name: 'Кружка ручной работы', price: 1900, image: 'img/products/mug.jpg',
         note: 'Керамика, 350 мл', category: 'Для дома', dirs: ['local'], interests: ['home', 'cooking'] } */
  products: [
    {id: 'kids-constructor', name: 'Большой конструктор «Город» (500+ деталей)', price: 4500, image: 'img/products/kids-constructor.jpg', note: 'Дома, машины и человечки — на несколько вечеров игры', category: 'Детям', dirs: ['hobby'], interests: ['toys','craft'], who: ['child'], ages: ['3-6','7-11'], occasions: ['birthday','newyear','just']},
    {id: 'kids-science', name: 'Набор юного химика: 30 опытов', price: 2900, image: 'img/products/kids-science.jpg', note: 'Безопасные опыты с понятной инструкцией', category: 'Детям', dirs: ['hobby'], interests: ['science','toys'], who: ['child'], ages: ['3-6','7-11'], occasions: ['birthday','newyear','school']},
    {id: 'kids-art', name: 'Набор для рисования в чемоданчике (120 предметов)', price: 2500, image: 'img/products/kids-art.jpg', note: 'Карандаши, фломастеры, пастель и краски в одном кейсе', category: 'Детям', dirs: ['hobby'], interests: ['craft'], who: ['child'], ages: ['3-6','7-11'], occasions: ['birthday','newyear','just','school']},
    {id: 'kids-stars', name: 'Ночник-проектор звёздного неба', price: 2200, image: 'img/products/kids-stars.jpg', note: 'Превращает потолок детской в звёздное небо', category: 'Детям', dirs: ['care'], interests: ['nature','toys'], who: ['child'], ages: ['3-6','7-11'], occasions: ['birthday','newyear','just']},
    {id: 'kids-boardgame', name: 'Семейная настольная игра на смекалку', price: 1900, image: 'img/products/kids-boardgame.jpg', note: 'Играют дети и взрослые, партия — 20 минут', category: 'Детям', dirs: ['events'], interests: ['games'], who: ['child','parent','friend','teen'], ages: ['3-6','7-11','12-14','15-17','18-25','36-50','51-65'], occasions: ['newyear','just','birthday']},
    {id: 'teen-headphones', name: 'Беспроводные наушники с шумоподавлением', price: 6900, image: 'img/products/teen-headphones.jpg', note: 'До 30 часов музыки без подзарядки', category: 'Гаджеты', dirs: ['hobby'], interests: ['music','tech'], who: ['friend','partner','teen'], ages: ['12-14','15-17','18-25','26-35'], occasions: ['birthday','newyear']},
    {id: 'teen-instant-camera', name: 'Камера моментальной печати + 20 кадров', price: 9500, image: 'img/products/teen-instant-camera.jpg', note: 'Фото печатается сразу — для вечеринок и поездок', category: 'Гаджеты', dirs: ['story'], interests: ['tech','travel','fashion'], who: ['friend','partner','teen'], ages: ['12-14','15-17','18-25','26-35'], occasions: ['birthday','newyear']},
    {id: 'teen-karting', name: 'Сертификат на картинг для двоих', price: 5000, image: 'img/products/teen-karting.jpg', note: 'Заезд 2 × 10 минут с инструктажем · сертификат в конверте', category: 'Впечатления', dirs: ['events'], interests: ['sport'], who: ['friend','partner','teen'], ages: ['12-14','15-17','18-25','26-35'], occasions: ['birthday','just']},
    {id: 'teen-sketch', name: 'Набор для скетчинга: скетчбук и 48 маркеров', price: 3200, image: 'img/products/teen-sketch.jpg', note: 'Спиртовые маркеры и плотная бумага', category: 'Хобби и творчество', dirs: ['hobby'], interests: ['craft'], who: ['friend','teen'], ages: ['12-14','15-17','18-25','26-35'], occasions: ['birthday','newyear','just','school']},
    {id: 'love-star-map', name: 'Постер «Звёздное небо в день вашей встречи»', price: 3500, image: 'img/products/love-star-map.jpg', note: 'Карта звёзд по дате и городу, рамка А4', category: 'С историей', dirs: ['story'], interests: ['home','nature','travel'], who: ['partner','teen'], ages: ['12-14','15-17','18-25','26-35','36-50','51-65'], occasions: ['anniversary','birthday']},
    {id: 'love-photobook', name: 'Фотокнига «Наша история», 30 страниц', price: 4900, image: 'img/products/love-photobook.jpg', note: 'Соберём из ваших фото, твёрдая обложка', category: 'С историей', dirs: ['story'], interests: ['books','travel'], who: ['partner','parent','teen'], ages: ['12-14','15-17','18-25','26-35','36-50','51-65','66+'], occasions: ['anniversary','birthday','wedding','jubilee']},
    {id: 'love-cooking-class', name: 'Кулинарный мастер-класс для двоих', price: 7500, image: 'img/products/love-cooking-class.jpg', note: 'Готовите ужин вместе с шефом, а потом его едите · сертификат в конверте', category: 'Впечатления', dirs: ['events'], interests: ['cooking'], who: ['partner','friend'], ages: ['18-25','26-35','36-50','51-65'], occasions: ['anniversary','just','birthday']},
    {id: 'love-spa', name: 'Сертификат в спа для двоих', price: 12000, image: 'img/products/love-spa.jpg', note: 'Бассейн, сауна и массаж — 3 часа · сертификат в конверте', category: 'Забота', dirs: ['care','events'], interests: ['beauty'], who: ['partner','parent'], ages: ['18-25','26-35','36-50','51-65','66+'], occasions: ['anniversary','birthday','holiday','jubilee']},
    {id: 'love-bracelet', name: 'Серебряный браслет с гравировкой', price: 8900, image: 'img/products/love-bracelet.jpg', note: 'Гравируем имя, дату или короткую фразу', category: 'С историей', dirs: ['story'], interests: ['beauty','fashion'], who: ['partner','teen'], ages: ['12-14','15-17','18-25','26-35','36-50','51-65'], occasions: ['anniversary','birthday','holiday']},
    {id: 'love-weekend', name: 'Выходные в загородном отеле для двоих', price: 25000, image: 'img/products/love-weekend.jpg', note: '2 ночи с завтраками, 1–2 часа от Москвы · сертификат в конверте', category: 'Впечатления', dirs: ['events'], interests: ['travel','nature'], who: ['partner','parent'], ages: ['18-25','26-35','36-50','51-65','66+'], occasions: ['anniversary','birthday','jubilee','holiday']},
    {id: 'friend-coffee', name: 'Набор для заваривания кофе: воронка, весы, зерно', price: 5900, image: 'img/products/friend-coffee.jpg', note: 'Для тех, кто любит кофе «как в кофейне» дома', category: 'Для дома', dirs: ['hobby'], interests: ['cooking','home'], who: ['friend','partner','colleague'], ages: ['18-25','26-35','36-50','51-65'], occasions: ['birthday','move','just','wedding','work']},
    {id: 'friend-climbing', name: 'Сертификат на скалодром: 3 занятия', price: 4500, image: 'img/products/friend-climbing.jpg', note: 'С инструктором и снаряжением, без опыта · сертификат в конверте', category: 'Впечатления', dirs: ['events'], interests: ['sport'], who: ['friend','partner','teen'], ages: ['12-14','15-17','18-25','26-35'], occasions: ['birthday','just']},
    {id: 'friend-smartwatch', name: 'Фитнес-часы с пульсометром', price: 12900, image: 'img/products/friend-smartwatch.jpg', note: 'Шаги, сон, тренировки и уведомления', category: 'Гаджеты', dirs: ['care'], interests: ['sport','tech'], who: ['friend','partner','parent'], ages: ['18-25','26-35','36-50','51-65'], occasions: ['birthday','newyear']},
    {id: 'friend-guitar', name: 'Сертификат: 4 урока гитары', price: 6000, image: 'img/products/friend-guitar.jpg', note: 'Индивидуально, инструмент дают на уроке · сертификат в конверте', category: 'Впечатления', dirs: ['events','hobby'], interests: ['music'], who: ['friend','partner','teen'], ages: ['12-14','15-17','18-25','26-35','36-50','51-65'], occasions: ['birthday','just']},
    {id: 'friend-reader', name: 'Электронная книга с подсветкой', price: 14900, image: 'img/products/friend-reader.jpg', note: 'Тысячи книг в кармане, экран не устаёт глаза', category: 'Книги и музыка', dirs: ['hobby'], interests: ['books','tech'], who: ['friend','partner','parent'], ages: ['18-25','26-35','36-50','51-65','66+'], occasions: ['birthday','newyear','retire','school']},
    {id: 'friend-bookbox', name: 'Книжный бокс: 2 книги по интересам + закладка', price: 3500, image: 'img/products/friend-bookbox.jpg', note: 'Подберём книги по анкете', category: 'Книги и музыка', dirs: ['local'], interests: ['books'], who: ['friend','colleague','teen'], ages: ['12-14','15-17','18-25','26-35','36-50','51-65'], occasions: ['birthday','newyear','just']},
    {id: 'work-planner', name: 'Кожаный ежедневник с тиснением имени', price: 3500, image: 'img/products/work-planner.jpg', note: 'Датированный на год, тиснение инициалов', category: 'С историей', dirs: ['story'], interests: ['books'], who: ['colleague','parent'], ages: ['18-25','26-35','36-50','51-65'], occasions: ['work','newyear','school']},
    {id: 'work-tea', name: 'Набор чая: 6 сортов в подарочной коробке', price: 2900, image: 'img/products/work-tea.jpg', note: 'Чёрный, зелёный, улун и травяные сборы', category: 'Вкусное', dirs: ['local'], interests: ['cooking','health'], who: ['colleague','parent','elder'], ages: ['18-25','26-35','36-50','51-65','66+'], occasions: ['newyear','work','just']},
    {id: 'work-mug', name: 'Кружка ручной работы от керамистов', price: 1900, image: 'img/products/work-mug.jpg', note: 'Керамика, 350 мл, каждая немного разная', category: 'Для дома', dirs: ['local'], interests: ['home','cooking'], who: ['colleague','friend'], ages: ['18-25','26-35','36-50','51-65'], occasions: ['work','newyear','move','just']},
    {id: 'parent-massager', name: 'Массажёр для шеи и плеч', price: 6500, image: 'img/products/parent-massager.jpg', note: 'Снимает напряжение после рабочего дня', category: 'Забота', dirs: ['care'], interests: ['health','home','beauty'], who: ['parent','partner','elder'], ages: ['36-50','51-65','66+'], occasions: ['birthday','newyear']},
    {id: 'parent-blanket', name: 'Плед из шерсти мериноса', price: 7900, image: 'img/products/parent-blanket.jpg', note: 'Тёплый, мягкий, не колется', category: 'Для дома', dirs: ['care'], interests: ['home','health'], who: ['parent','elder','partner'], ages: ['36-50','51-65','66+'], occasions: ['birthday','newyear','move','jubilee','retire']},
    {id: 'parent-grill', name: 'Набор для гриля в компактном кейсе', price: 5500, image: 'img/products/parent-grill.jpg', note: 'Щипцы, лопатка и вилка в кейсе 40 см', category: 'Для природы и путешествий', dirs: ['hobby'], interests: ['cooking','travel','garden'], who: ['parent','friend'], ages: ['36-50','51-65'], occasions: ['birthday','just']},
    {id: 'parent-thermos', name: 'Термос 1 л и походный набор посуды', price: 5200, image: 'img/products/parent-thermos.jpg', note: 'Для рыбалки, походов и поездок за город', category: 'Для природы и путешествий', dirs: ['hobby'], interests: ['travel','sport','garden'], who: ['parent','friend'], ages: ['36-50','51-65','66+'], occasions: ['birthday','anniversary','jubilee','retire']},
    {id: 'parent-pottery', name: 'Мастер-класс по гончарному делу для двоих', price: 6000, image: 'img/products/parent-pottery.jpg', note: 'Делаете свою посуду на гончарном круге · сертификат в конверте', category: 'Впечатления', dirs: ['events'], interests: ['craft'], who: ['parent','partner','friend'], ages: ['18-25','26-35','36-50','51-65'], occasions: ['birthday','anniversary','just']},
    {id: 'parent-retro-speaker', name: 'Bluetooth-колонка в стиле ретро', price: 6500, image: 'img/products/parent-retro-speaker.jpg', note: 'Деревянный корпус, тёплый звук, радио', category: 'Книги и музыка', dirs: ['hobby'], interests: ['music','home'], who: ['parent','partner','elder'], ages: ['36-50','51-65','66+'], occasions: ['birthday','anniversary','newyear','jubilee','retire']},
    {id: 'elder-photo-frame', name: 'Цифровая фоторамка с семейными фото', price: 7500, image: 'img/products/elder-photo-frame.jpg', note: 'Загрузим ваши фото заранее — останется только включить', category: 'С историей', dirs: ['story'], interests: ['home','health'], who: ['elder','parent'], ages: ['51-65','66+'], occasions: ['birthday','newyear','anniversary','jubilee']},
    {id: 'elder-garden', name: 'Набор садовода в деревянном ящике', price: 4200, image: 'img/products/elder-garden.jpg', note: 'Инструменты, перчатки и семена', category: 'Для природы и путешествий', dirs: ['hobby'], interests: ['garden'], who: ['elder','parent'], ages: ['36-50','51-65','66+'], occasions: ['birthday','just','retire','jubilee']},
    {id: 'elder-family-tree', name: 'Родословная книга в кожаном переплёте', price: 9900, image: 'img/products/elder-family-tree.jpg', note: 'Для истории семьи, фото и воспоминаний', category: 'С историей', dirs: ['story'], interests: ['books'], who: ['elder','parent'], ages: ['51-65','66+'], occasions: ['birthday','anniversary','jubilee','retire']},
    {id: 'elder-audiobooks', name: 'Колонка + год подписки на аудиокниги', price: 6900, image: 'img/products/elder-audiobooks.jpg', note: 'Удобно, когда глаза устают читать', category: 'Книги и музыка', dirs: ['care'], interests: ['books','music','health'], who: ['elder'], ages: ['51-65','66+'], occasions: ['birthday','newyear']},
    {id: 'local-candles', name: 'Набор соевых свечей ручной работы', price: 2300, image: 'img/products/local-candles.jpg', note: '3 свечи с ароматами леса, кофе и цитруса', category: 'Для дома', dirs: ['local'], interests: ['home','beauty'], who: ['friend','colleague','partner','teen'], ages: ['12-14','15-17','18-25','26-35','36-50','51-65'], occasions: ['move','newyear','just','holiday','wedding']},
    {id: 'local-honey', name: 'Фермерский набор мёда и варенья', price: 2600, image: 'img/products/local-honey.jpg', note: '4 баночки от небольших хозяйств', category: 'Вкусное', dirs: ['local'], interests: ['cooking'], who: ['parent','elder','colleague'], ages: ['36-50','51-65','66+'], occasions: ['newyear','just','move']},
    {id: 'care-skincare', name: 'Набор ухода за кожей', price: 4500, image: 'img/products/care-skincare.jpg', note: 'Крем, сыворотка и маска для лица', category: 'Забота', dirs: ['care'], interests: ['beauty'], who: ['partner','friend','parent'], ages: ['18-25','26-35','36-50','51-65'], occasions: ['birthday','newyear','just','holiday']},
    {id: 'care-scarf', name: 'Кашемировый шарф', price: 6800, image: 'img/products/care-scarf.jpg', note: 'Тёплый и лёгкий, нейтральные цвета', category: 'Забота', dirs: ['care'], interests: ['fashion','beauty','health'], who: ['parent','partner','elder'], ages: ['36-50','51-65','66+'], occasions: ['newyear','birthday','holiday']},
    {id: 'baby-sorter', name: 'Деревянный сортер с фигурками', price: 2200, image: 'img/products/baby-sorter.jpg', note: 'Экологичное дерево, безопасная краска', category: 'Детям', dirs: ['care'], interests: ['toys'], who: ['child','friend','colleague'], ages: ['0-2'], occasions: ['birth','baby','birthday','newyear']},
    {id: 'baby-album', name: 'Фотоальбом «Мой первый год»', price: 2900, image: 'img/products/baby-album.jpg', note: 'Страницы для фото и заметок по месяцам', category: 'С историей', dirs: ['story','care'], interests: ['books'], who: ['child','friend','colleague'], ages: ['0-2'], occasions: ['birth','baby']},
    {id: 'baby-blanket', name: 'Муслиновый плед с именем малыша', price: 3500, image: 'img/products/baby-blanket.jpg', note: 'Мягкий хлопок, вышивка имени', category: 'Детям', dirs: ['care','story'], interests: ['toys'], who: ['child','friend','colleague'], ages: ['0-2'], occasions: ['birth','baby','birthday']},
    {id: 'baby-music', name: 'Музыкальный мобиль на кроватку', price: 4200, image: 'img/products/baby-music.jpg', note: 'Тихие мелодии и мягкие игрушки', category: 'Детям', dirs: ['care'], interests: ['music','toys'], who: ['child','friend','colleague'], ages: ['0-2'], occasions: ['birth','baby']},
    {id: 'kids-railway', name: 'Деревянная железная дорога', price: 4900, image: 'img/products/kids-railway.jpg', note: 'Рельсы, мост и паровозик — 40 деталей', category: 'Детям', dirs: ['hobby'], interests: ['toys','games'], who: ['child'], ages: ['3-6'], occasions: ['birthday','newyear','just']},
    {id: 'kids-sand', name: 'Кинетический песок с формочками', price: 1900, image: 'img/products/kids-sand.jpg', note: 'Не пачкается, 2 кг и 12 формочек', category: 'Детям', dirs: ['hobby'], interests: ['craft','toys'], who: ['child'], ages: ['3-6','7-11'], occasions: ['birthday','just','school']},
    {id: 'kids-crystals', name: 'Набор для выращивания кристаллов', price: 2100, image: 'img/products/kids-crystals.jpg', note: '6 кристаллов разных цветов за неделю', category: 'Детям', dirs: ['hobby'], interests: ['science','craft'], who: ['child','teen'], ages: ['7-11','12-14'], occasions: ['birthday','newyear','school']},
    {id: 'kids-encyclopedia', name: 'Энциклопедия «Как устроен мир»', price: 2700, image: 'img/products/kids-encyclopedia.jpg', note: 'Большие иллюстрации и опыты дома', category: 'Книги и музыка', dirs: ['hobby'], interests: ['books','science'], who: ['child'], ages: ['7-11'], occasions: ['birthday','school','newyear']}
  ],

  /* ---------- АНКЕТА (quiz.html) ----------
     type: 'single' — один ответ; 'multi' — несколько (max — сколько можно);
           'range' — ползунок (бюджет).
     Порядок логичный: кому → возраст → повод → увлечения → бюджет.
     В вариантах: [значение, подпись] или [значение, подпись, условие].
     Условие показывает вариант только тем, кому он подходит (по ответам выше):
       { who: ['child', 'teen'] }          — только если «Кому дарим?» — один из этих;
       { age: ['0-2', '3-6'] }             — только для этого возраста;
       { not: { who: ['child', 'teen'] } } — всем, кроме этих.
     Условия можно сочетать: { who: ['child'], not: { age: ['0-2'] } }.
     У одного значения бывает несколько подписей для разных получателей
     (взрослому «Кулинария и кофе», ребёнку «Готовить и печь») — значение то же.
     Поменяли ответ выше — неподходящие ответы ниже снимаются сами
     (выбрали ребёнка — «Юбилей» исчезнет и из списка, и из ответов).
     titleBy — заголовок вопроса под получателя: { child: 'Сколько лет ребёнку?' }.
     Значения связывают ответы с товарами: у товара interests / who / ages / occasions —
     те же значения. В конце анкеты — вещи из products, которые подходят под ответы. */
  quiz: {
    eyebrow: 'Анкета dargo',
    title: 'Расскажите, кого *радуем*',
    lead: 'Пять коротких вопросов — и сразу покажем вещи, которые подойдут.',
    start: 'Начать анкету',
    time: '≈ 2 минуты',
    next: 'Дальше',
    back: 'Назад',
    finish: 'Показать подарки',
    close: 'Закрыть анкету',
    step: 'Вопрос',
    of: 'из',
    preset: 'Направление',
    questions: [
      {
        id: 'who', type: 'single', title: 'Кому дарим?',
        options: [['partner', 'Любимому человеку'], ['parent', 'Маме или папе'], ['friend', 'Другу или подруге'],
                  ['colleague', 'Коллеге'], ['child', 'Ребёнку до 12 лет'], ['teen', 'Подростку 12–17 лет'],
                  ['elder', 'Бабушке или дедушке']]
      },
      {
        id: 'age', type: 'single', title: 'Сколько лет получателю?',
        titleBy: { child: 'Сколько лет ребёнку?', teen: 'Сколько лет подростку?' },
        options: [
          ['0-2', 'до 3 лет', { who: ['child'] }],
          ['3-6', '3–6 лет', { who: ['child'] }],
          ['7-11', '7–11 лет', { who: ['child'] }],
          ['12-14', '12–14 лет', { who: ['teen'] }],
          ['15-17', '15–17 лет', { who: ['teen'] }],
          ['18-25', '18–25 лет', { who: ['partner', 'friend', 'colleague'] }],
          ['26-35', '26–35 лет', { who: ['partner', 'friend', 'colleague', 'parent'] }],
          ['36-50', '36–50 лет', { who: ['partner', 'friend', 'colleague', 'parent'] }],
          ['51-65', '51–65 лет', { not: { who: ['child', 'teen'] } }],
          ['66+', '66 лет и старше', { not: { who: ['child', 'teen'] } }]
        ]
      },
      {
        id: 'occasion', type: 'single', title: 'Какой повод?',
        options: [
          ['birth', 'Рождение или крестины', { who: ['child'], age: ['0-2'] }],
          ['birthday', 'День рождения'],
          ['jubilee', 'Юбилей', { not: { who: ['child', 'teen'] } }],
          ['newyear', 'Новый год'],
          ['holiday', '8 Марта или 23 Февраля', { not: { age: ['0-2', '3-6'] } }],
          ['anniversary', 'Годовщина свадьбы', { who: ['partner', 'parent', 'elder'] }],
          ['wedding', 'Свадьба', { who: ['friend', 'colleague'] }],
          ['baby', 'Рождение малыша', { who: ['friend', 'colleague'] }],
          ['school', 'Детский сад или первый класс', { who: ['child'], age: ['3-6'] }],
          ['school', 'Школа: 1 сентября или выпускной', { who: ['child', 'teen'], not: { age: ['0-2', '3-6'] } }],
          ['move', 'Новоселье или переезд', { who: ['partner', 'parent', 'friend', 'elder'] }],
          ['work', 'Новая работа или повышение', { who: ['partner', 'parent', 'friend', 'colleague'] }],
          ['retire', 'Выход на пенсию', { who: ['parent', 'colleague', 'elder'], not: { age: ['18-25', '26-35', '36-50'] } }],
          ['just', 'Просто так']
        ]
      },
      {
        id: 'interests', type: 'multi', max: 4, title: 'Чем увлекается?', hint: 'До четырёх вариантов',
        titleBy: { child: 'Что любит?' },
        options: [
          ['toys', 'Игрушки и конструкторы', { who: ['child'] }],
          ['books', 'Книги и кино', { not: { who: ['child'] } }],
          ['books', 'Книжки и мультфильмы', { who: ['child'] }],
          ['craft', 'Творчество и рукоделие', { not: { who: ['child'] } }],
          ['craft', 'Рисование и поделки', { who: ['child'], not: { age: ['0-2'] } }],
          ['cooking', 'Кулинария и кофе', { not: { who: ['child', 'teen'] } }],
          ['cooking', 'Готовить и печь', { who: ['child'], age: ['7-11'] }],
          ['sport', 'Спорт и активный отдых', { not: { who: ['child'] } }],
          ['sport', 'Спорт и подвижные игры', { who: ['child'], not: { age: ['0-2'] } }],
          ['games', 'Настольные и видеоигры', { who: ['partner', 'friend', 'teen'] }],
          ['games', 'Игры и головоломки', { who: ['child'], not: { age: ['0-2'] } }],
          ['science', 'Наука и опыты', { who: ['child', 'teen'], not: { age: ['0-2'] } }],
          ['travel', 'Путешествия', { not: { who: ['child'] } }],
          ['home', 'Дом и уют', { not: { who: ['child', 'teen'] } }],
          ['garden', 'Сад, дача и растения', { who: ['parent', 'elder'] }],
          ['music', 'Музыка'],
          ['tech', 'Техника и гаджеты', { not: { who: ['child', 'elder'] } }],
          ['nature', 'Природа и растения', { who: ['partner', 'friend', 'colleague'] }],
          ['nature', 'Животные и природа', { who: ['child'] }],
          ['beauty', 'Красота и уход', { not: { who: ['child', 'elder'] } }],
          ['health', 'Здоровье и забота о себе', { who: ['elder'] }],
          ['fashion', 'Мода и стиль', { who: ['teen'] }]
        ]
      },
      {
        id: 'budget', type: 'range', title: 'Какой бюджет на подарок?', hint: 'Только сам подарок: без доставки и премиальной упаковки',
        min: 1500, max: 30000, step: 500, value: 5000
      }
    ],
    result: {
      eyebrow: 'Подборка готова',
      title: 'Вот что *подойдёт*',
      lead: 'Вещи под ваши ответы: от самых подходящих.',
      emptyLead: 'Каталог пополняется — места под подходящие вещи уже готовы. Загляните чуть позже.',
      direction: 'Направление',
      budget: 'до',
      emptySlots: 8,             // сколько пустых мест показывать, пока товаров нет
      maxProducts: 12,           // сколько вещей показывать максимум
      edit: 'Изменить ответы',
      restart: 'Пройти заново',
      catalog: 'Все подборки'
    }
  },

  /* ---------- УПАКОВКА (packaging.html) ----------
     Два варианта, как в бизнес-плане: базовая входит в каждый заказ,
     премиальную ручной работы ({packagingPremium}) выбирает примерно каждый пятый.
     В примерочной у базовой — классическая коробка и цвета с пометкой basic: true;
     у премиальной — все цвета и все формы (shapes). */
  packaging: {
    eyebrow: 'Упаковка',
    title: ['Упаковка, которую', '*жалко* открывать'],
    lead: 'Базовая коробка с лентой и открыткой уже входит в каждый заказ. Для особого повода — премиальная ручной работы: больше цветов и пять форм коробки.',
    // Первый экран: цены обоих вариантов
    priceBasic: 'Базовая',
    pricePremium: 'Премиальная',

    tiersTitle: 'Два *варианта*',
    // Числа цветов и форм в списках ниже — по спискам boxes, ribbons и shapes
    tiers: [
      {
        id: 'basic',
        name: 'Базовая',
        price: '{packagingBasic}',
        note: 'Входит в каждый заказ',
        text: 'Аккуратная коробка, в которой не стыдно дарить.',
        features: [
          'Жёсткая коробка классической формы, матовая бумага soft-touch',
          '6 цветов коробки и 6 цветов ленты',
          'Атласная лента с бантом',
          'Шёлковая бумага внутри — ничего не гремит',
          'Открытка с вашим текстом'
        ],
        cta: 'Примерить базовую'
      },
      {
        id: 'premium',
        name: 'Премиальная',
        sub: 'ручной работы',
        price: '{packagingPremium}',
        note: 'Выбирает каждый пятый',
        text: 'Для поводов, которые запомнятся надолго.',
        features: [
          '5 форм коробки: классика, куб, плоская, шляпная, шестигранная',
          '16 цветов коробки и 16 цветов ленты, есть золото и серебро',
          'Бант из двойного сатина, завязанный вручную',
          'Атласное ложе под каждую вещь',
          'Открытка, написанная пером от руки'
        ],
        cta: 'Примерить премиальную'
      }
    ],

    pickerEyebrow: 'Примерочная',
    pickerTitle: 'Подберите *сочетание*',
    pickerLead: 'Выберите вариант, покрутите коробку и примерьте цвета — всё меняется на лету.',
    dragHint: 'Потяните, чтобы покрутить',
    tierLabel: 'Вариант упаковки',
    shapeLabel: 'Форма',
    boxLabel: 'Коробка',
    ribbonLabel: 'Лента',
    more: 'Ещё четыре формы и 20 цветов, включая золото и серебро, — в премиальной',
    moreButton: 'Открыть премиальную',
    totalLabel: 'Упаковка',

    // Формы премиальной коробки. 3D строится кодом (js/boxkit.js → DargoKit.formDims):
    // form: rect — прямоугольная, round — круглая, hex — шестигранная;
    // w, d, h — ширина, глубина и высота корпуса в условных единицах сцены.
    // Первая форма — классическая, она же у базовой упаковки.
    shapes: [
      { id: 'classic', name: 'Классика', note: 'для большинства подарков', form: 'rect', w: 2.5, d: 2.3, h: 0.8 },
      { id: 'cube', name: 'Куб', note: 'для высоких вещей', form: 'rect', w: 2.0, d: 2.0, h: 1.5 },
      { id: 'flat', name: 'Плоская', note: 'для шарфа, книги, украшений', form: 'rect', w: 2.9, d: 1.9, h: 0.46 },
      { id: 'round', name: 'Шляпная', note: 'круглая, как у модистки', form: 'round', w: 2.4, d: 2.4, h: 1.15 },
      { id: 'hex', name: 'Шестигранная', note: 'для сладостей и свечей', form: 'hex', w: 2.6, h: 0.9 }
    ],

    // Цвета примерочной: имя + HEX. basic: true — есть и в базовой упаковке
    // (остальные — только в премиальной). metal: true — лента с металлическим блеском
    boxes: [
      { name: 'Эспрессо', color: '#1C1613', basic: true },
      { name: 'Графит', color: '#2E2F33' },
      { name: 'Чёрный', color: '#111111' },
      { name: 'Полночь', color: '#1C2540', basic: true },
      { name: 'Изумруд', color: '#1E4638', basic: true },
      { name: 'Шалфей', color: '#55604F' },
      { name: 'Олива', color: '#5E5C36' },
      { name: 'Бордо', color: '#55202B', basic: true },
      { name: 'Ягода', color: '#6B4148' },
      { name: 'Терракота', color: '#9C5440' },
      { name: 'Карамель', color: '#A06F45' },
      { name: 'Пудра', color: '#D8B7AC', basic: true },
      { name: 'Лаванда', color: '#A69BB8' },
      { name: 'Небо', color: '#9DB3C6' },
      { name: 'Лён', color: '#CDBBA3' },
      { name: 'Молочный', color: '#ECE4D7', basic: true }
    ],
    ribbons: [
      { name: 'Индиго', color: '#2B3A73', basic: true },
      { name: 'Полночь', color: '#1F2A55' },
      { name: 'Небесный', color: '#8FA9CB' },
      { name: 'Изумруд', color: '#2C6A55', basic: true },
      { name: 'Шалфей', color: '#8D9A84' },
      { name: 'Шампань', color: '#D9C3A0', basic: true },
      { name: 'Золото', color: '#C9A04A', metal: true },
      { name: 'Серебро', color: '#C4C8CD', metal: true },
      { name: 'Молочный', color: '#F1E9DC', basic: true },
      { name: 'Пудра', color: '#E2B8AE' },
      { name: 'Розовый', color: '#D78A9C' },
      { name: 'Алый', color: '#B3262E', basic: true },
      { name: 'Бордо', color: '#6E1F2E' },
      { name: 'Терракота', color: '#A85A43' },
      { name: 'Лиловый', color: '#8B6AA8' },
      { name: 'Чёрный', color: '#151515', basic: true }
    ],
    stepsTitle: 'Как упаковываем',
    steps: [
      'Подбираем коробку точно по размеру подарка.',
      'Выстилаем шёлковой бумагой, а в премиальной — атласом, фиксируем каждую вещь.',
      'Завязываем бант и вкладываем открытку с вашим текстом.',
      'Фотографируем готовую коробку и присылаем вам перед отправкой.'
    ],
    cta: 'Подобрать подарок'
  },

  /* ---------- БИЗНЕСУ (business.html) ---------- */
  business: {
    eyebrow: 'Бизнесу',
    title: ['Подарки для команды', 'и *клиентов*'],
    lead: 'Берём на себя всё: подбор, закупку, упаковку с вашим логотипом и доставку по списку адресов.',
    stats: [
      { value: 'от 10', label: 'получателей в одной рассылке' },
      { value: '48 ч', label: 'на подборку под ваш бюджет' },
      { value: '1 счёт', label: 'и один договор на всю рассылку' }
    ],
    benefitsTitle: 'Почему с нами *проще*',
    benefits: [
      { title: 'Персонально каждому', text: 'Не одинаковые наборы, а подарки по короткой анкете каждого получателя.' },
      { title: 'Фирменная упаковка', text: 'Тиснение логотипа на табличке крышки, лента в цветах бренда.' },
      { title: 'Доставка по списку', text: 'Присылаете таблицу адресов — мы развозим и присылаем отчёт с фото вручения.' },
      { title: 'Один счёт и договор', text: 'Работаем по договору, все расходы и закрывающие документы — в одном месте.' }
    ],
    formEyebrow: 'Заявка',
    formTitle: 'Расскажите о *задаче*',
    formLead: 'Ответим в течение рабочего дня и предложим подборку под бюджет.',
    fields: [
      { id: 'company', label: 'Компания', placeholder: 'ООО «Пример»' },
      { id: 'name', label: 'Как к вам обращаться', placeholder: 'Имя', required: true },
      { id: 'contact', label: 'Телефон или почта', placeholder: '+7 900 000-00-00', required: true },
      { id: 'count', label: 'Сколько получателей', placeholder: 'Например: 40' },
      { id: 'note', label: 'Повод и пожелания', placeholder: 'Новый год, бюджет около 5 000 ₽ на человека', textarea: true }
    ],
    submit: 'Отправить заявку',
    sentTitle: 'Спасибо! Заявка *принята*',
    sentText: 'Это демо-версия: заявка сохранена только в этом браузере.',
    required: 'Заполните это поле'
  },

  /* ---------- ВОПРОСЫ (faq.html) ---------- */
  faqPage: {
    eyebrow: 'Вопросы',
    title: ['Частые', '*вопросы*'],
    lead: 'Коротко о ценах, сроках и доставке. Не нашли ответ — напишите нам, ответим в течение дня.',
    contactTitle: 'Остался вопрос?',
    contactText: 'Контакты появятся здесь. А пока — пройдите анкету: подходящие вещи покажем сразу.',
    contactButton: 'Пройти анкету'
  },

  /* ---------- Вопросы и ответы (раскрывающийся список) ---------- */
  faq: [
    {
      q: 'Сколько стоит услуга?',
      a: 'Стоимость подарка плюс комиссия {commissionPercent} от неё и доставка от {deliveryFrom}. Базовая упаковка входит в заказ, премиальная ручной работы — {packagingPremium}.'
    },
    {
      q: 'Чем отличается премиальная упаковка?',
      a: 'Её собирают вручную: пять форм коробки на выбор, 16 цветов коробки и 16 цветов ленты, включая золото и серебро, а открытку пишут пером от руки. Примерить можно в разделе «Упаковка».'
    },
    {
      q: 'Можно ли вложить открытку?',
      a: 'Да, открытка есть в любой упаковке. В премиальной ваш текст переносим пером от руки на плотный хлопковый картон.'
    },
    {
      q: 'Как быстро будут варианты?',
      a: 'Сразу. Ответьте на пять вопросов анкеты — и в конце увидите вещи, которые подходят получателю.'
    },
    {
      q: 'Сколько идёт доставка?',
      a: 'По городу — от одного дня после того, как вы выбрали вещь. Курьер вручает лично в удобное время.'
    },
    {
      q: 'Что, если ничего не подошло?',
      a: 'Измените ответы в анкете — подборка сразу обновится. А в «Подборках» можно посмотреть все вещи.'
    },
    {
      q: 'Можно сохранить сюрприз?',
      a: 'Да. Курьер не называет состав и цену, а в коробке нет чеков. Фото вручения получите только вы.'
    },
    {
      q: 'Какой минимальный бюджет?',
      a: 'Подарок — от {budgetFrom}. Базовая упаковка входит в заказ, доставка и премиальная упаковка оплачиваются отдельно.'
    },
    {
      q: 'Работаете с компаниями?',
      a: 'Да: подарки сотрудникам и клиентам по списку, с логотипом на упаковке. Подробности — в разделе «Бизнесу».'
    }
  ],

  /* ---------- УСЛОВИЯ: цены, комиссия, личные данные ----------
     Отдельный блок, а не строчки в карточках разделов: на главной (#terms,
     после «Направлений») и на странице «Бизнесу». Цены — из prices.
     value — крупно, text — пояснение, link — ссылка под пояснением. */
  terms: {
    eyebrow: 'Условия',
    title: 'Честно о *цене* и данных',
    lead: 'Всё, что важно знать до заказа, — в одном месте, без мелкого шрифта.',
    button: 'Все вопросы',
    items: [
      { label: 'Комиссия сервиса', value: '{commissionPercent}', text: 'От стоимости подарка. Без минимальной суммы и скрытых платежей.' },
      { label: 'Упаковка', value: '{packagingBasic}', text: 'Базовая входит в каждый заказ. Премиальная ручной работы — {packagingPremium}.',
        link: { href: 'packaging.html', label: 'Примерить упаковку' } },
      { label: 'Доставка', value: 'от {deliveryFrom}', text: 'Курьер по городу, от одного дня. Вручает лично, в удобное время.' },
      { label: 'Бюджет подарка', value: 'от {budgetFrom}', text: 'Цена самой вещи — без доставки и премиальной упаковки.' },
      { label: 'Личные данные', value: '152-ФЗ', text: 'Имя, телефон и адрес получателя нужны только для доставки. Никому, кроме курьера, их не передаём.',
        link: { href: 'privacy.html', label: 'Как обрабатываем данные' } },
      { label: 'Тайна подарка', value: 'Без чеков', text: 'Курьер не называет состав и цену, в коробке нет чеков. Фото вручения видите только вы.' }
    ]
  },

  /* ---------- ПОЛИТИКА КОНФИДЕНЦИАЛЬНОСТИ (privacy.html) ----------
     Демо-текст для защиты проекта. Перед запуском сервиса сверьте с юристом. */
  privacy: {
    eyebrow: 'Политика конфиденциальности',
    title: ['Как мы бережём', '*ваши данные*'],
    lead: 'Какие данные нужны dargo, кто их видит и когда мы их удаляем. Всё — по Федеральному закону «О персональных данных».',
    sections: [
      { title: 'Какие данные собираем', items: [
        'Ваше имя и телефон или почту — чтобы согласовать подарок и сообщить о вручении.',
        'Имя, телефон и адрес получателя — только для доставки.',
        'Ответы анкеты — чтобы подобрать вещи. В демо-версии они хранятся только в вашем браузере.'
      ] },
      { title: 'Зачем', items: [
        'Подобрать, купить, упаковать и доставить подарок.',
        'Прислать вам фото готовой коробки и фото вручения.',
        'Компаниям — выставить счёт и подготовить закрывающие документы.'
      ] },
      { title: 'Кому передаём', items: [
        'Курьеру — только имя, телефон и адрес получателя.',
        'Больше никому: не продаём данные и не передаём их рекламным сервисам.'
      ] },
      { title: 'Сколько храним', items: [
        'Данные получателя — до вручения и ещё месяц на случай вопросов, затем удаляем.',
        'Документы об оплате — столько, сколько требует закон.'
      ] },
      { title: 'Тайна подарка', items: [
        'Курьер не называет состав и цену подарка.',
        'В коробке нет чеков, фото вручения видите только вы.'
      ] },
      { title: 'Ваши права', items: [
        'Узнать, какие данные о вас есть, исправить или удалить их — достаточно написать нам.',
        'Отозвать согласие на обработку данных можно в любой момент.'
      ] }
    ],
    note: 'Демо-редакция для защиты проекта. Перед запуском сервиса текст проверит юрист.',
    contactTitle: 'Вопрос о данных?',
    contactText: 'Напишите нам — ответим, какие данные хранятся, и удалим их по вашей просьбе. Контакты появятся здесь.',
    terms: 'Условия и цены'
  },

  /* ---------- Финальный призыв ---------- */
  cta: {
    eyebrow: 'Готовы удивить?',
    title: 'Пусть подарок *приедет сам*',
    text: 'Две минуты на анкету — и сразу видно, что подарить.',
    button: 'Подобрать подарок'
  },

  /* ---------- Подвал ---------- */
  footer: {
    about: 'Подбираем, покупаем, упаковываем и доставляем подарки.',
    privacy: 'Политика конфиденциальности',
    terms: 'Условия и цены',
    contacts: 'Контакты появятся здесь',
    copyright: 'dargo. Демо-версия для защиты проекта.'
  },

  /* ---------- Настройки 3D-коробки (цвета в HEX) ---------- */
  scene: {
    // Цвета коробки: на шаге «Варианты» сцена плавно проходит по ним.
    // Последний цвет = фирменный (на нём коробка остаётся).
    boxPalette: ['#1C1613', '#34402F', '#4A2B32', '#1C1613'],
    // Цвета атласной ленты (столько же, сколько цветов коробки)
    ribbonPalette: ['#1F2A55', '#D9C3A0', '#A85A43', '#1F2A55'],
    plate: '#D9C3A0',              // табличка на крышке (шампань)
    lining: '#9F92B3',             // обивка стенок изнутри (пыльная сирень)
    tray: '#BFA57D',               // перегородки и дно внутри
    satin: '#BCA98F',              // атласные подушечки в отделениях
    // Подсветка снизу при наведении на отделение в распаковке (по порядку отделений 01–04)
    underglow: ['#FF9A66', '#A6E3A0', '#FF8FB6', '#FFC46A'],
    foil: '#D8B57A',               // золотое тиснение
    foilText: 'ДАРГО',
    foilSubtext: 'ПОДАРКИ С ЗАБОТОЙ',
    cardText: 'Для тебя',          // открытка внутри коробки
    dust: true,                    // золотая пыль в свете (false — выключить)
    // 'auto' — само подстраивается под компьютер (рекомендуется);
    // 'low'  — проще и легче, для слабых ноутбуков;
    // 'off'  — без 3D: вместо коробки её готовая картинка (img/box.webp);
    // 'high' — максимум качества, без автоснижения.
    quality: 'auto'
  }
};
