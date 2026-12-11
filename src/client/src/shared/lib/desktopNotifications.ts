/**
 * ACC-05 : permission des notifications du bureau, demandée au premier choix de « Notifications du bureau ». Vrai
 * seulement si le navigateur l'accorde ; un navigateur sans l'API répond non.
 */
export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof Notification === 'undefined') {
    return false
  }
  if (Notification.permission === 'granted') {
    return true
  }
  return (await Notification.requestPermission()) === 'granted'
}
