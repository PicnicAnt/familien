// Familien's service worker: shows cooking-timer messages sent by the server (Web Push).

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/** How often, and how many times more, a timer's message rings again while it is not answered. */
const RING_AGAIN_MS = 12_000;
const RING_AGAIN_TIMES = 5;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

self.addEventListener("push", (event) => {
  let message = { title: "Familien", body: "", url: "/", tag: "familien" };
  try {
    message = { ...message, ...event.data.json() };
  } catch {
    // Not JSON: show the defaults.
  }
  const show = () =>
    self.registration.showNotification(message.title, {
      body: message.body,
      tag: message.tag,
      // Rings (sound, vibration) each time it is shown again, and stays until answered.
      renotify: true,
      requireInteraction: true,
      vibrate: [600, 200, 600, 200, 600, 200, 1200],
      icon: "/pwa-192.png",
      badge: "/pwa-192.png",
      actions: [{ action: "open", title: "Gå til trinnet" }],
      data: { url: message.url },
    });
  // Like a kitchen timer: it rings again a few times, until it is tapped or swiped away.
  event.waitUntil(
    (async () => {
      await show();
      for (let time = 0; time < RING_AGAIN_TIMES; time++) {
        await wait(RING_AGAIN_MS);
        const open = await self.registration.getNotifications({ tag: message.tag });
        if (open.length === 0) return;
        await show();
      }
    })(),
  );
});

// A tap opens the cooking page, in the app window when there is one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // The cooking page already open (any step) is reused; only its #step changes.
      const page = url.split("#")[0];
      const open = windows.find((client) => client.url.split("#")[0] === page) ?? windows[0];
      if (open) return open.focus().then((client) => (client.url === url ? client : client.navigate(url)));
      return self.clients.openWindow(url);
    }),
  );
});
