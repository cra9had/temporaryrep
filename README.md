# WhatsappRust Frontend V0

Отдельный frontend-only репозиторий для дизайна и быстрой итерации интерфейса.

Что внутри:
- `React + Vite + TypeScript`
- тот же UI, что в `v2`, но без Electron и backend
- моковые данные и моковый bridge, чтобы экран был интерактивным

Запуск:

```bash
npm install
npm run dev
```

Сборка:

```bash
npm run build
```

Что можно спокойно менять для дизайна:
- `src/App.tsx`
- `src/styles.css`

Моковая логика лежит в:
- `src/mockBridge.ts`

Если будешь отдавать в v0.dev, лучше загружать именно эту папку, а не весь основной проект.
