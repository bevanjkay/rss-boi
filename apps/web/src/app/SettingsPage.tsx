import type { BadgeSetup } from "./badge-setup";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useAppearance } from "./appearance-context";
import { OptionGroup } from "./appearance-controls";
import { BadgeSetupNotice } from "./BadgeSetup";
import { FormError, LoadError, PageHeader } from "./common";
import { HackerNewsSettingsCard } from "./HackerNewsSettings";
import { KeyboardShortcutsToggle } from "./KeyboardShortcuts";
import { ReadingSettingsCard, ThemeSettingsCard } from "./ReadingSettings";
import { SaveStatus } from "./SaveStatus";
import { useToast } from "./toast-context";

const ADD_PERSON_COMMAND = `docker compose exec api pnpm --filter @rss-boi/api users:create \\
  --email person@example.com --password 'a-temporary-password'`;

export default function SettingsPage({
  badgeSetup,
  isAdmin,
  onLogout,
}: {
  badgeSetup: BadgeSetup | null;
  isAdmin: boolean;
  onLogout: () => void;
}) {
  const queryClient = useQueryClient();
  const { preferences: { feedSort }, update: updateAppearance } = useAppearance();
  const showToast = useToast();
  const settingsQuery = useQuery({
    queryFn: api.getSettings,
    queryKey: ["settings"],
    retry: false,
  });
  const [defaultPollMinutes, setDefaultPollMinutes] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const effectiveDefaultPollMinutes = defaultPollMinutes ?? String(settingsQuery.data?.defaultPollMinutes ?? 30);

  const settingsMutation = useMutation({
    mutationFn: () => api.updateSettings({
      defaultPollMinutes: Number(effectiveDefaultPollMinutes),
    }),
    onSuccess: async () => {
      showToast(`Feeds will be checked every ${effectiveDefaultPollMinutes} minutes.`);
      setDefaultPollMinutes(null);
      await queryClient.invalidateQueries({
        queryKey: ["settings"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["subscriptions"],
      });
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () => api.changePassword(currentPassword, newPassword),
    onSuccess: () => {
      showToast("Password changed.");
      setCurrentPassword("");
      setNewPassword("");
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" />

      {settingsQuery.error
        ? <LoadError error={settingsQuery.error} onRetry={() => void settingsQuery.refetch()} title="Couldn't load your settings" />
        : null}

      <div className="grid gap-6 *:min-w-0 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="font-semibold leading-none tracking-tight">Feeds</h2>
            <CardDescription>Add, edit and remove feeds, or import and export your list.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <OptionGroup
              label="Sort feed list"
              onChange={feedSort => updateAppearance({ feedSort })}
              options={[
                { id: "alphabetical", label: "A to Z" },
                { id: "unread-first", label: "Unread first" },
              ]}
              value={feedSort}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild className="w-fit" variant="outline">
                <Link to="/feeds">Manage feeds</Link>
              </Button>
              <SaveStatus only={["feedSort"]} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-semibold leading-none tracking-tight">Checking for new posts</h2>
            <CardDescription>The default for every feed. Individual feeds can override it.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                settingsMutation.mutate();
              }}
            >
              <div className="grid gap-2">
                <Label htmlFor="settings-poll">Check feeds every (minutes)</Label>
                <Input
                  disabled={!settingsQuery.data}
                  id="settings-poll"
                  inputMode="numeric"
                  max={1440}
                  min={5}
                  onChange={event => setDefaultPollMinutes(event.target.value)}
                  required
                  type="number"
                  value={effectiveDefaultPollMinutes}
                />
              </div>
              <FormError error={settingsMutation.error} />
              <Button className="w-fit" disabled={!settingsQuery.data || settingsMutation.isPending} type="submit">
                {settingsMutation.isPending ? "Saving..." : "Save"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <HackerNewsSettingsCard />

        <ReadingSettingsCard />
        <ThemeSettingsCard />

        {badgeSetup
          ? <BadgeSetupNotice className="sm:col-span-2" setup={badgeSetup} />
          : null}

        <Card className="max-md:sm:col-span-2">
          <CardHeader>
            <h2 className="font-semibold leading-none tracking-tight">Password</h2>
            <CardDescription>Change the password you sign in with.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                passwordMutation.mutate();
              }}
            >
              <div className="grid gap-2">
                <Label htmlFor="settings-current-pw">Current password</Label>
                <Input
                  autoComplete="current-password"
                  id="settings-current-pw"
                  onChange={event => setCurrentPassword(event.target.value)}
                  required
                  type="password"
                  value={currentPassword}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="settings-new-pw">New password</Label>
                <Input
                  aria-describedby="settings-new-pw-hint"
                  autoComplete="new-password"
                  id="settings-new-pw"
                  minLength={8}
                  onChange={event => setNewPassword(event.target.value)}
                  required
                  type="password"
                  value={newPassword}
                />
                <p className="text-xs text-muted-foreground" id="settings-new-pw-hint">At least 8 characters.</p>
              </div>
              <FormError error={passwordMutation.error} />
              <Button className="w-fit" disabled={passwordMutation.isPending} type="submit">
                {passwordMutation.isPending ? "Changing..." : "Change password"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Phones have no keys to press, but a tablet may have a keyboard attached. */}
        <Card className="max-md:hidden">
          <CardHeader>
            <h2 className="font-semibold leading-none tracking-tight">Keyboard</h2>
            <CardDescription>j and k move between articles, m marks read, o opens the original. Press ? for the full list.</CardDescription>
          </CardHeader>
          <CardContent>
            <KeyboardShortcutsToggle />
          </CardContent>
        </Card>

        {isAdmin
          ? (
              <Card className="sm:col-span-2">
                <CardHeader>
                  <h2 className="font-semibold leading-none tracking-tight">People</h2>
                  <CardDescription>Everyone who reads here has their own account, feeds and read posts. Accounts are created on the server.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 text-sm text-muted-foreground">
                  <pre className="overflow-x-auto rounded-lg bg-secondary px-4 py-3 font-mono text-xs text-secondary-foreground" tabIndex={0}>{ADD_PERSON_COMMAND}</pre>
                  <p>
                    {"To reset a password, use "}
                    <code className="font-mono text-xs text-foreground">users:reset-password</code>
                    {" with the same options."}
                  </p>
                </CardContent>
              </Card>
            )
          : null}

        <Card className="sm:col-span-2 lg:hidden">
          <CardHeader>
            <h2 className="font-semibold leading-none tracking-tight">Account</h2>
            <CardDescription>Sign out of RSS Boi on this device.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button className="text-destructive hover:text-destructive" onClick={onLogout} variant="outline">
              <LogOut className="h-4 w-4" />
              Log out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
