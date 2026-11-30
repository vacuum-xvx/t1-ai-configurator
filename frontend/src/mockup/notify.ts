// Уведомление о готовности теста: системное (если инженер разрешил) и метка в заголовке вкладки,
// чтобы увидеть, даже если ушёл на другую вкладку
export async function allowNotify() {
  try {
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  } catch {
    // браузер без уведомлений — останется метка во вкладке
  }
}

export function notify(title: string, body: string) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // без системного уведомления
  }
  if (document.hidden) {
    const old = document.title;
    document.title = `✓ ${title}`;
    const back = () => {
      document.title = old;
      document.removeEventListener('visibilitychange', back);
    };
    document.addEventListener('visibilitychange', back);
  }
}
