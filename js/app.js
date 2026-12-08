// ключі, під якими дані зберігаються в localStorage браузера
/**
 * ключ поточної дати
 */
const TODAY_STORAGE_KEY = 'bradbury_today';

/**
 * ключ прочитаного
 */
const READ_STORAGE_KEY = 'bradbury_read';

/**
 * база текстів, розбита за категоріями
 */
let library = {};

/**
 * поточна добірка
 */
let todayPicks = {};

/**
 * множина прочитаного
 */
let readUrls = new Set();

/**
 * повертає поточну дату в технічному форматі для порівняння в localStorage
 */
function getTodayKey() {
    const today = new Date();
    const year = today.getFullYear();

    // місяці нумеруються з 0, тому додаємо 1
    // padStart() додає нуль спереду для однозначних чисел
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

/**
 * виводить поточну дату на сторінку
 */
function renderDate() {
    const dateElement = document.querySelector('#current-date');

    // форматувальник дат
    const formatted = new Intl.DateTimeFormat('uk-UA', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    }).format(new Date());

    // Intl повертає день тижня з малої літери, підіймаємо першу літеру
    dateElement.textContent = formatted[0].toUpperCase() + formatted.slice(1);
}

/**
 * зчитує список прочитаних URL із localStorage та перетворює його на Set
 */
function loadReadUrls() {
    const savedRaw = localStorage.getItem(READ_STORAGE_KEY);

    // JSON.parse перетворює рядок назад у масив, а new Set() робить із нього множину
    return new Set(savedRaw ? JSON.parse(savedRaw) : []);
}

/**
 * зберігає поточну множину readUrls у localStorage
 */
function saveReadUrls() {
    // спочатку розгортаємо множину у звичайний масив
    localStorage.setItem(READ_STORAGE_KEY, JSON.stringify([...readUrls]));
}

/**
 * зберігає поточну добірку в localStorage разом із датою
 */
function saveTodayPicks() {
    const payload = {
        date: getTodayKey(),
        picks: todayPicks,
    };

    localStorage.setItem(TODAY_STORAGE_KEY, JSON.stringify(payload));
}

/**
 * формує список непрочитаних текстів певної категорії
 */
function getUnreadCandidates(category, excludeUrl = null) {
    // якщо такої категорії немає в library.json, підставляємо порожній масив
    const items = library[category] || [];

    // залишаємо лише ті тексти, яких немає в readUrls і які не збігаються з excludeUrl
    return items.filter(
        (item) => !readUrls.has(item.url) && item.url !== excludeUrl
    );
}

/**
 * видає випадковий елемент із переданого масиву
 */
function getRandomItem(list) {
    if (!list || list.length === 0) return null;

    // Math.random() дає дробове число [0, 1)
    // множимо на довжину й округлюємо вниз до цілого індексу
    const randomIndex = Math.floor(Math.random() * list.length);
    return list[randomIndex];
}

/**
 * завантажує добірку дня, актуальну для поточної дати,
 * якщо це перший візит або настав новий день - генерує нову трійку з непрочитаних текстів
 */
function loadTodayPicks() {
    const todayKey = getTodayKey();
    const savedRaw = localStorage.getItem(TODAY_STORAGE_KEY);

    // перевіряємо, чи є збережений вибір саме за поточну дату
    if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        if (saved.date === todayKey) {
            return saved.picks;
        }
    }

    // якщо настав новий день - підбираємо по одному випадковому непрочитаному тексту
    const newPicks = {
        poems: getRandomItem(getUnreadCandidates('poems')),
        essays: getRandomItem(getUnreadCandidates('essays')),
        stories: getRandomItem(getUnreadCandidates('stories')),
    };

    todayPicks = newPicks; // оновлюємо стан
    saveTodayPicks(); // фіксуємо вибір у localStorage, щоб він не змінювався після оновлення сторінки

    return newPicks;
}

/**
 * синхронізує картки на сторінці з поточним станом при старті й після кожної зміни стану
 */
function renderCards() {
    const cards = document.querySelectorAll('.card');

    for (const card of cards) {
        // дістаємо назву категорії з атрибута data-category
        const category = card.dataset.category;
        const item = todayPicks[category];

        // знаходимо елементи керування всередині конкретної картки
        const link = card.querySelector('.card-link');
        const readBtn = card.querySelector('.read');
        const changeBtn = card.querySelector('.change');

        // крайній випадок
        // у базі більше не залишилося непрочитаних текстів цієї категорії
        if (!item) {
            card.classList.remove('is-read');
            link.textContent = 'Усі тексти в цій категорії прочитано';
            link.removeAttribute('href');
            readBtn.disabled = true;
            changeBtn.disabled = true;
            continue;
        }

        // перевіряємо, чи прочитаний поточний текст і чи є на що його замінити
        const isRead = readUrls.has(item.url);
        const hasReplacement = getUnreadCandidates(category, item.url).length > 0;

        // другий аргумент у toggle(клас, умова)
        // додає клас якщо true, прибирає якщо false
        card.classList.toggle('is-read', isRead);

        // підставляємо дані твору в посилання
        link.textContent = item.title;
        link.href = item.url;

        // оновлюємо доступність кнопок
        readBtn.disabled = false;
        changeBtn.disabled = !hasReplacement;
    }
}

/**
 * перемикає статусс "прочитано" / "не прочитано" для поточного тексту в обраній категорії
 */
function toggleRead(category) {
    const item = todayPicks[category];
    if (!item) return;

    // якщо URL вже є в історії - видаляємо його (скасування кліку), інакше - додаємо
    if (readUrls.has(item.url)) {
        readUrls.delete(item.url);
    } else {
        readUrls.add(item.url);
    }

    saveReadUrls();
    renderCards();
}

/**
 * заміняє поточний тексту у вказаній категорії на інший випадковий непрочитаний текст
 */
function replaceItem(category) {
    const currentItem = todayPicks[category];

    // ?. безпечно читає url, навіть якщо currentItem виявиться null
    const candidates = getUnreadCandidates(category, currentItem?.url);
    const newItem = getRandomItem(candidates);

    if (!newItem) return;

    todayPicks[category] = newItem; // записуємо новий твір у добірку дня
    saveTodayPicks(); // зберігаємо в пам'ять
    renderCards(); // перемальовуємо картки
}

/**
 * обробляє кліки по кнопках за допомогою делегування подій:
 * замість окремих слухачів на кожну кнопку - один спільний слухач на .wrapper
 */
function setupEventListeners() {
    const wrapper = document.querySelector('.wrapper');

    wrapper.addEventListener('click', (event) => {
        // шукаємо найближчу кнопку від елемента, на який клікнули
        const button = event.target.closest('button');
        if (!button) return;

        // визначаємо, усередині якої саме картки знаходиться натиснута кнопка
        const card = button.closest('.card');
        if (!card) return;

        const category = card.dataset.category;

        // за класом кнопки вирішуємо, яку дію виконати
        if (button.classList.contains('read')) {
            toggleRead(category);
        } else if (button.classList.contains('change')) {
            replaceItem(category);
        }
    });
}

/**
 * ініціалізація після завантаження сторінки
 */
async function init() {
    renderDate();

    // асинхронно завантажуємо файл library.json і парсимо його в JS-об'єкт
    const response = await fetch('./data/library.json');
    library = await response.json();

    // спочатку завантажуємо історію прочитаного, щоб loadTodayPicks() знав, що виключити
    readUrls = loadReadUrls();
    todayPicks = loadTodayPicks();

    renderCards(); // малюємо початковий інтерфейс
    setupEventListeners(); // вмикаємо інтерактивність
}

init();