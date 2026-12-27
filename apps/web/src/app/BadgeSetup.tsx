import type { BadgeSetup } from "./badge-setup";
import { Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAppleDeviceName } from "./badge-setup";
import { StatusNotice } from "./common";

/** How to get unread counts on the app icon of an iPhone or iPad. Without `onDismiss` it stays put, as in Settings. */
export function BadgeSetupNotice({ className, onDismiss, setup }: { className?: string; onDismiss?: () => void; setup: BadgeSetup }) {
  const device = getAppleDeviceName();
  const { body, title } = {
    blocked: {
      body: `Notifications are off for RSS Boi. Turn them on in ${device} Settings > Notifications > RSS Boi, then turn on Badges.`,
      title: "Unread badges are blocked",
    },
    enable: {
      body: setup.hasFailed
        ? `Your ${device} didn't allow it. You can try again.`
        : `Your ${device} asks for notification permission first. RSS Boi only uses it for the number on its icon.`,
      title: "Show unread posts on the app icon",
    },
    install: {
      body: `In Safari, choose Share, then Add to Home Screen. Opened from there, RSS Boi can also show how many posts are unread on its icon.`,
      title: `Add RSS Boi to your ${device}`,
    },
    unavailable: {
      body: `Unread counts on the app icon need iOS or iPadOS 16.4 or newer.`,
      title: `Unread badges don't work on this ${device}`,
    },
  }[setup.step];

  return (
    <StatusNotice
      action={(
        <>
          {setup.step === "enable"
            ? (
                <Button disabled={setup.isPending} onClick={setup.enable} size="sm" variant="outline">
                  {setup.isPending ? "Turning on..." : "Turn on"}
                </Button>
              )
            : null}
          {onDismiss
            ? (
                <Button onClick={onDismiss} size="sm" variant="ghost">Not now</Button>
              )
            : null}
        </>
      )}
      body={body}
      className={className}
      icon={Smartphone}
      title={title}
    />
  );
}
