import { readFile, writeFile } from 'node:fs/promises';
import Parser from 'rss-parser';
import * as cheerio from 'cheerio';

/**
 * шлях до файлу БД, обчислений відносно цього скрипта
 */
const LIBRARY_PATH = new URL('../data/library.json', import.meta.url);

/**
 * спільний заголовок User-Agent для всіх HTTP-запитів (і RSS, і HTML),
 * щоб сервери не блокували скрипт як підозрілого бота
 */
const USER_AGENT = 'Mozilla/5.0 (compatible; BradburyChallengeBot/1.0)';

/**
 * єдиний список джерел за категоріями;
 * type: 'rss' потребує name та url;
 * type: 'html' потребує name, url та selector (CSS-селектор заголовка або посилання)
 */
const SOURCES = {
    poems: [
        {
            type: 'rss',
            name: 'Українська літературна газета',
            url: 'https://litgazeta.com.ua/category/poetry/feed/',
        },
        {
            type: 'rss',
            name: 'UABook',
            url: 'https://uabook.com.ua/category/virsh/feed/',
        },
        {
            type: 'html',
            name: 'Poems.com.ua',
            url: 'https://poems.com.ua/section/klasychna-poeziia/',
            selector: '.poems_card_title a',
        },
    ],
    essays: [
        {
            type: 'rss',
            name: 'Коридор',
            url: 'https://korydor.in.ua/ua/feed/',
        },
        {
            type: 'rss',
            name: 'Kontur Media',
            url: 'https://kontur.media/feed/',
        },
        {
            type: 'html',
            name: 'Амнезія',
            url: 'https://amnesia.in.ua/all',
            selector: '.t404__title',
            descrSelector: '.t404__descr',
            onlyUkrainian: true,
        },
    ],
    stories: [
        {
            type: 'rss',
            name: 'Українська літературна газета',
            url: 'https://litgazeta.com.ua/category/prose/feed/',
        },
        {
            type: 'rss',
            name: 'UABook',
            url: 'https://uabook.com.ua/category/novela/feed/',
        },
        {
            type: 'html',
            name: 'Poems.com.ua',
            url: 'https://poems.com.ua/section/proza/',
            selector: '.poems_card_title a',
        },
    ],
};

/**
 * екземпляр RSS-парсера
 */
const rssParser = new Parser({
    timeout: 15000,
    headers: { 'User-Agent': USER_AGENT },
});

/**
 * зчитує поточний файл data/library.json
 */
async function loadLibrary() {
    try {
        const rawData = await readFile(LIBRARY_PATH, 'utf-8');
        return JSON.parse(rawData);
    } catch (error) {
        // якщо файлу немає
        if (error.code === 'ENOENT') {
            return { poems: [], essays: [], stories: [] };
        }
        throw error;
    }
}

/**
 * зберігає оновлений об'єкт бібліотеки у файл data/library.json
 */
async function saveLibrary(library) {
    const jsonString = JSON.stringify(library, null, 2);
    await writeFile(LIBRARY_PATH, jsonString + '\n', 'utf-8');
}

/**
 * прибирає зайві пробіли та переноси рядків усередині заголовка
 */
function cleanText(text) {
    return text.replace(/\s+/g, ' ').trim();
}

/**
 * перевіряє, чи текст написаний українською
 */
function isUkrainianText(text) {
    // /i ігнорує регістр
    const hasUkrainianLetters = /[іїєґ]/i.test(text);
    const hasRussianLetters = /[ыъэё]/i.test(text);

    return hasUkrainianLetters && !hasRussianLetters;
}

/**
 * завантажує та розбирає одну RSS-стрічку, приводячи кожен запис до нашого контракту даних
 */
async function fetchRssItems(source) {
    const feed = await rssParser.parseURL(source.url);

    return feed.items
        // відсіюємо биті записи, у яких немає посилання або заголовка
        .filter((item) => item.link && item.title)
        // перетворюємо "сирий" RSS-об'єкт на чистий формат
        .map((item) => ({
            title: cleanText(item.title),
            url: item.link.trim(),
            source: source.name,
        }));
}

/**
 * завантажує HTML-сторінку через fetch і витягує тексти за допомогою cheerio та CSS-селектора
 */
async function fetchHtmlItems(source) {
    const response = await fetch(source.url, {
        headers: { 'User-Agent': USER_AGENT },
        // скасовуємо запит, якщо сайт не відповідає довше 15 секунд
        signal: AbortSignal.timeout(15000),
    });

    // fetch не кидає помилку на 404/500 автоматично, тому перевіряємо статус
    if (!response.ok) {
        throw new Error(`HTTP статус ${response.status}`);
    }

    const html = await response.text();
    const $ = cheerio.load(html);
    const items = [];

    $(source.selector).each((_, element) => {
        const $el = $(element);
        const title = cleanText($el.text());

        // шукаємо href на самому елементі, на батьківському <a> або на дочірньому <a>
        const rawHref =
            $el.closest('a').attr('href') ||
            $el.find('a').first().attr('href');

        if (!title || !rawHref) return;

        // якщо для джерела увімкнено фільтр мови - перевіряємо заголовок разом із описом
        if (source.onlyUkrainian) {
            const descr = source.descrSelector
                ? cleanText($el.parent().find(source.descrSelector).text())
                : '';

            if (!isUkrainianText(`${title} ${descr}`)) return;
        }

        // перетворюємо відносні посилання на повні URL
        let absoluteUrl;
        try {
            absoluteUrl = new URL(rawHref, source.url).href;
        } catch {
            // пропускаємо невалідні href
            return;
        }

        items.push({
            title,
            url: absoluteUrl,
            source: source.name,
        });
    });

    return items;
}

/**
 * обирає потрібний парсер залежно від типу джерела (rss або html)
 */
async function fetchItems(source) {
    if (source.type === 'rss') {
        return fetchRssItems(source);
    }
    if (source.type === 'html') {
        return fetchHtmlItems(source);
    }
    throw new Error(`Невідомий тип джерела: ${source.type}`);
}

/**
 * читає стару базу, обходить усі джерела, відфільтровує дублікати й записує результат
 */
async function updateLibrary() {
    const library = await loadLibrary();
    let totalAdded = 0;

    // проходимо по кожній категорії
    for (const [category, sources] of Object.entries(SOURCES)) {
        // гарантуємо, що масив категорії існує в library
        if (!Array.isArray(library[category])) {
            library[category] = [];
        }

        // збираємо всі вже наявні URL у Set для перевірки дублікатів
        const existingUrls = new Set(library[category].map((item) => item.url));

        for (const source of sources) {
            try {
                console.log(`Завантажую [${category}] (${source.type.toUpperCase()}) з "${source.name}"...`);
                const items = await fetchItems(source);

                let addedFromSource = 0;

                for (const item of items) {
                    if (!existingUrls.has(item.url)) {
                        library[category].push(item);
                        existingUrls.add(item.url);
                        addedFromSource++;
                        totalAdded++;
                    }
                }

                console.log(`Знайдено: ${items.length}, додано нових: ${addedFromSource}`);
            } catch (error) {
                // якщо один сайт недоступний або змінив верстку - логуємо помилку й ідемо далі
                console.error(`Помилка для "${source.name}" (${source.url}): ${error.message}`);
            }
        }
    }

    await saveLibrary(library);
    console.log(`\nГотово! Усього додано нових текстів: ${totalAdded}`);
}

// запускаємо оновлення
updateLibrary();