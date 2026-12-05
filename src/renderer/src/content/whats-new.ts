export type WhatsNewItem = {
  emoji: string;
  title: string;
  description: string;
};

export type WhatsNewEntry = {
  version: string;
  title: string;
  subtitle: string;
  bannerLabel: string;
  emoji: string;
  items: WhatsNewItem[];
};

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    version: '0.0.9-alpha',
    title: 'Знакомься с Hearth',
    subtitle: 'Новое имя, новая визуальная система и более надёжная основа для следующих крупных обновлений.',
    bannerLabel: 'НОВАЯ ГЛАВА',
    emoji: '🔥',
    items: [
      {
        emoji: '✦',
        title: 'Новое имя и значок',
        description: 'Приложение получило название Hearth и собственную визуальную идентичность.'
      },
      {
        emoji: '↻',
        title: 'Переход без потери данных',
        description: 'Аккаунт, переписки и настройки переносятся автоматически; потребуется один повторный вход.'
      },
      {
        emoji: '⚙️',
        title: 'Надёжная основа',
        description: 'Внутренняя структура приложения подготовлена к дальнейшему развитию и крупным функциям.'
      }
    ]
  }
];
