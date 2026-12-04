export const PERMISSION_FLAGS = [
  { label: 'Администратор', value: 1 << 0 },
  { label: 'Управление пространством', value: 1 << 1 },
  { label: 'Управление ролями', value: 1 << 2 },
  { label: 'Управление каналами', value: 1 << 3 },
  { label: 'Просмотр каналов', value: 1 << 4 },
  { label: 'Отправка сообщений', value: 1 << 5 },
  { label: 'Модерация сообщений', value: 1 << 6 },
  { label: 'Вход в голос', value: 1 << 7 },
  { label: 'Говорить', value: 1 << 8 },
  { label: 'Транслировать экран', value: 1 << 9 },
  { label: 'Приоритетный голос', value: 1 << 10 }
] as const;
