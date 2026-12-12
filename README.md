# Дарго

Демо-сайт сервиса подбора подарков «Дарго»: не список идей, а готовый упакованный подарок у получателя.

## Как открыть
- **Локально / с флешки:** скачайте репозиторий (Code → Download ZIP), распакуйте и дважды кликните `index.html`. Интернет не нужен.
- **Онлайн:** через GitHub Pages (Settings → Pages → Branch: `main`, папка `/ (root)`).

## Структура
- `index.html` — разметка
- `css/style.css` — стили (переменные, mobile-first)
- `js/data.js` — все тексты, цены и шаги в одном месте
- `js/ui.js` — прелоадер, курсор, магнитные кнопки, меню
- `js/scene.js` — 3D-подарок на three.js
- `js/scroll.js` — Lenis + GSAP ScrollTrigger, сторителлинг, маркиза
- `libs/` — three.js r152, GSAP, ScrollTrigger, Lenis
- `fonts/` — Unbounded и Onest (woff2, кириллица)
