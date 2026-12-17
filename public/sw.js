// Familien's service worker: shows cooking-timer messages sent by the server (Web Push).

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = { title: "Familien", body: "", url: "/", tag: "familien" };
  try {
    message = { ...message, ...event.data.json() };
  } catch {
    // Not JSON: show the defaults.
  }
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      tag: message.tag,
      renotify: true,
      requireInteraction: true,
      vibrate: [400, 200, 400, 200, 800],
      icon: "/pwa-192.png",
      badge: "/pwa-192.png",
      data: { url: message.url },
    }),
  );
});

// A tap opens the cooking page, in the app window when there is one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url === url) ?? windows[0];
      if (open) return open.focus().then((client) => (client.url === url ? client : client.navigate(url)));
      return self.clients.openWindow(url);
    }),
  );
});
