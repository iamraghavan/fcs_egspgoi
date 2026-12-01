"use client";

import { useState } from "react";
import { AlertCircle, BellRing, CheckCircle, Loader2, RotateCw, Send } from "lucide-react";
import { Button } from "./ui/button";
import { useToast } from "@/hooks/use-toast";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import { apiFetch } from "@/lib/api";

const sampleTitle = "CreditWise sample notification";
const sampleBody = "Device alerts are enabled. Credit decisions and announcements will appear here.";

async function showDeviceSample() {
  if (Notification.permission !== "granted") throw new Error("Allow notifications for this site first.");
  const worker = await navigator.serviceWorker.register("/notification-preview-sw.js", {
    scope: "/notification-preview/",
  });
  await worker.showNotification(sampleTitle, {
    body: sampleBody,
    icon: "/favicon.ico",
    tag: "creditwise-device-sample",
    data: { url: "/u/portal/dashboard/notifications" },
  });
}

function systemInstructions() {
  if (typeof navigator === "undefined") return "Check your device notification settings.";
  const agent = navigator.userAgent;
  if (/Windows/i.test(agent))
    return "Windows: Settings → System → Notifications. Turn on notifications for your browser and check Do not disturb.";
  if (/Macintosh|Mac OS X/i.test(agent))
    return "Mac: System Settings → Notifications. Allow notifications for your browser and check Focus.";
  if (/Android/i.test(agent))
    return "Android: Settings → Apps → your browser → Notifications. Allow notifications and check Do Not Disturb.";
  if (/iPhone|iPad/i.test(agent))
    return "iPhone/iPad: Settings → Notifications. Allow notifications for your browser or installed web app and check Focus.";
  return "Allow notifications for your browser in your device settings and check Do Not Disturb.";
}

export function PushNotificationManager() {
  const { toast } = useToast();
  const {
    isSupported,
    isConfigured,
    isSubscribed,
    permission,
    isProcessing,
    error,
    subscribeUser,
    unsubscribeUser,
    refreshPermission,
  } = usePushNotifications();
  const [isTestProcessing, setIsTestProcessing] = useState(false);
  const [isSampleProcessing, setIsSampleProcessing] = useState(false);

  const showSample = async () => {
    setIsSampleProcessing(true);
    try {
      await showDeviceSample();
      toast({
        title: "Sample requested",
        description: "If you do not see it, check your device notification settings and Do Not Disturb.",
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Could not show sample",
        description: "Check browser and system notification settings, then retry.",
      });
    } finally {
      setIsSampleProcessing(false);
    }
  };

  const enablePush = async () => {
    if (await subscribeUser()) await showSample();
  };

  const sendTestNotification = async () => {
    setIsTestProcessing(true);
    try {
      const result = await apiFetch("/notifications/test", { method: "POST" });
      window.dispatchEvent(new Event("notifications-updated"));
      toast({
        title: "Test sent",
        description:
          result.channels?.fcm === "delivered"
            ? "A push was sent to a registered device and a copy was added to your inbox."
            : "The test is in your inbox, but push delivery was unavailable. Check the push service setup.",
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Could not send test",
        description: "Check your connection and retry. If the problem continues, contact your site administrator.",
      });
    } finally {
      setIsTestProcessing(false);
    }
  };

  if (isProcessing) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Checking notification status...
      </div>
    );
  }

  if (!isSupported) {
    return (
      <p className="text-sm text-muted-foreground">
        This browser cannot receive push notifications. Use a supported browser on a secure connection. Your in-app
        inbox is still available.
      </p>
    );
  }

  if (!isConfigured) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Browser push is not configured for this site. Ask an administrator to check Firebase settings. Your in-app inbox
        is still available.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {isSubscribed ? (
        <div className="flex items-start gap-3 rounded-lg border border-success/40 bg-success-bg p-3 text-sm text-success-text">
          <CheckCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Push notifications are active on this device.</span>
        </div>
      ) : permission === "denied" ? (
        <div role="alert" className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <div className="flex items-start gap-2 font-medium text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Notifications are blocked for this site
          </div>
          <ol className="ml-5 list-decimal space-y-1 text-muted-foreground">
            <li>Open the site controls beside the address bar, then set Notifications to Allow.</li>
            <li>{systemInstructions()}</li>
            <li>Return here, reload the page and enable push notifications.</li>
          </ol>
          <Button variant="outline" size="sm" onClick={refreshPermission}>
            <RotateCw className="mr-2 h-4 w-4" />
            Check permission again
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <Button onClick={() => void enablePush()}>
            <BellRing className="mr-2 h-4 w-4" />
            {permission === "granted" ? "Retry push registration" : "Enable Push Notifications"}
          </Button>
          <p className="text-xs text-muted-foreground">
            {permission === "default"
              ? "Device alerts need your permission. When your browser asks, select Allow. You can still use the in-app inbox if you decline."
              : "Browser permission is allowed. Complete device registration to receive alerts when this app is closed."}
          </p>
        </div>
      )}

      {error && permission !== "denied" && (
        <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <p className="font-medium text-destructive">
            {error.kind === "permission" ? "Notification permission is needed" : "Push registration did not finish"}
          </p>
          <p>{error.message}</p>
          {error.kind === "service" && <p className="text-muted-foreground">{systemInstructions()}</p>}
        </div>
      )}

      {permission === "granted" && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void showSample()} variant="outline" disabled={isSampleProcessing}>
            <BellRing className="mr-2 h-4 w-4" />
            {isSampleProcessing ? "Showing sample..." : "Show sample on this device"}
          </Button>
          {isSubscribed && (
            <Button onClick={() => void sendTestNotification()} variant="outline" disabled={isTestProcessing}>
              <Send className="mr-2 h-4 w-4" />
              {isTestProcessing ? "Sending test..." : "Send test from server"}
            </Button>
          )}
          {isSubscribed && (
            <Button onClick={() => void unsubscribeUser()} variant="ghost">
              Disable on this device
            </Button>
          )}
        </div>
      )}
      {permission === "granted" && (
        <p className="text-xs text-muted-foreground">
          The device sample checks browser and system display. The server test checks delivery and adds a copy to your
          inbox.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Your in-app notification inbox stays available even when device alerts are blocked.
      </p>
    </div>
  );
}
