"use client";

import { useEffect, useState } from "react";
import { removePushSubscriptionAction, savePushSubscriptionAction } from "@/lib/notifications/actions";

type State = "checking" | "unsupported" | "ios-install" | "blocked" | "off" | "on" | "busy";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

/** "Turn on phone notifications": asks permission, subscribes this phone, saves it on the server. */
export function PushToggle() {
  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const [state, setState] = useState<State>("checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const set = (s: State) => !cancelled && setState(s);
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported || !vapidKey) {
        const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
        const standalone = window.matchMedia("(display-mode: standalone)").matches;
        set(ios && !standalone ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return set("blocked");
      const sub = await currentSubscription();
      if (sub) {
        // Keep the server copy fresh (also moves a shared phone to whoever is logged in now).
        const json = sub.toJSON();
        await savePushSubscriptionAction({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, user_agent: navigator.userAgent });
      }
      set(sub ? "on" : "off");
    })().catch(() => set("unsupported"));
    return () => {
      cancelled = true;
    };
  }, [vapidKey]);

  async function turnOn() {
    setError(null);
    setState("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey!) }));
      const json = sub.toJSON();
      const res = await savePushSubscriptionAction({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, user_agent: navigator.userAgent });
      if (res.error) {
        setError(res.error);
        return setState("off");
      }
      setState("on");
    } catch {
      setError("Could not turn on notifications on this phone. Check your internet and try again.");
      setState("off");
    }
  }

  async function turnOff() {
    setState("busy");
    const sub = await currentSubscription().catch(() => null);
    if (sub) {
      await removePushSubscriptionAction(sub.endpoint);
      await sub.unsubscribe().catch(() => undefined);
    }
    setState("off");
  }

  const box = "rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200";
  const button = "mt-3 min-h-12 w-full rounded-xl px-4 text-base font-semibold";
  if (state === "checking") return null;
  return (
    <div className={`${box} mb-5`} data-testid="push-toggle" data-state={state}>
      <p className="text-lg font-semibold">Phone notifications</p>
      {state === "on" ? (
        <>
          <p className="text-base text-slate-700">On. This phone will get a message when your order is confirmed, on the way, when we receive your payment, and the day before collection.</p>
          <button type="button" onClick={turnOff} className={`${button} text-slate-700 ring-1 ring-slate-300`}>
            Turn off on this phone
          </button>
        </>
      ) : state === "off" || state === "busy" ? (
        <>
          <p className="text-base text-slate-700">Get a message on this phone when your order is confirmed, on the way, when we receive your payment, and the day before collection.</p>
          <button type="button" onClick={turnOn} disabled={state === "busy"} className={`${button} bg-brand-600 text-white disabled:bg-brand-500/60`}>
            {state === "busy" ? "Please wait…" : "Turn on notifications"}
          </button>
        </>
      ) : state === "blocked" ? (
        <p className="text-base text-slate-700">Notifications are blocked for LOFROST on this phone. To allow them: open the browser menu → Settings → Site settings → Notifications.</p>
      ) : state === "ios-install" ? (
        <p className="text-base text-slate-700">On iPhone, first add LOFROST to your Home Screen (Share → Add to Home Screen), then open it from there to turn on notifications.</p>
      ) : (
        <p className="text-base text-slate-700">This phone or browser cannot show notifications. You will still see them here in the app.</p>
      )}
      {error ? <p className="mt-2 text-base text-red-700" role="alert">{error}</p> : null}
    </div>
  );
}
