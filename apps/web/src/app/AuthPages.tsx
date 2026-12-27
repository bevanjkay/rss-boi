import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { BoiTile, FormError } from "./common";

function AuthCard({
  action,
  children,
  description,
  title,
}: {
  action: React.ReactNode;
  children: React.ReactNode;
  description: string;
  title: string;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-4 flex items-center gap-3 text-sm font-medium text-foreground">
            <BoiTile className="boi-settle" size={48} />
            RSS Boi
          </div>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-balance wrap-anywhere">{title}</h1>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
        <CardFooter>
          <p className="text-xs text-muted-foreground">{action}</p>
        </CardFooter>
      </Card>
    </main>
  );
}

export function LoginPage({ serverName }: { serverName: string | null }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const loginMutation = useMutation({
    mutationFn: () => api.login(email, password),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["session"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["subscriptions"],
        }),
      ]);
      navigate("/");
    },
  });

  return (
    <AuthCard
      action="No account yet, or forgotten your password? Ask whoever runs this server. They can set either up for you."
      description="Sign in to pick up your feeds where you left off."
      title={serverName && serverName !== "RSS Boi"
        ? `Sign in to ${serverName}`
        : "Sign in"}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          loginMutation.mutate();
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="login-email">Email</Label>
          <Input
            autoComplete="email"
            id="login-email"
            onChange={event => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="login-password">Password</Label>
          <Input
            autoComplete="current-password"
            id="login-password"
            onChange={event => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </div>
        <FormError error={loginMutation.error} />
        <Button disabled={loginMutation.isPending} type="submit">
          {loginMutation.isPending ? "Signing in..." : "Sign in"}
        </Button>
      </form>
    </AuthCard>
  );
}

export function SetupPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [instanceName, setInstanceName] = useState("RSS Boi");
  const [defaultPollMinutes, setDefaultPollMinutes] = useState("30");
  const [hasCheckedPasswords, setHasCheckedPasswords] = useState(false);
  const confirmPasswordRef = useRef<HTMLInputElement | null>(null);
  const showMismatch = hasCheckedPasswords && !!confirmPassword && password !== confirmPassword;
  const setupMutation = useMutation({
    mutationFn: () => api.setup({
      defaultPollMinutes: Number(defaultPollMinutes),
      email,
      instanceName,
      password,
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["setup-status"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["session"],
      });
      navigate("/feeds");
    },
  });

  return (
    <AuthCard
      action="Setup only runs once. You can add accounts for other people later: Settings shows how."
      description="Create the admin account for this server. You'll add your first feed next."
      title="Welcome to RSS Boi"
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();

          if (password !== confirmPassword) {
            setHasCheckedPasswords(true);
            confirmPasswordRef.current?.focus();
            return;
          }

          setupMutation.mutate();
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="setup-name">Server name</Label>
          <Input
            aria-describedby="setup-name-hint"
            id="setup-name"
            maxLength={80}
            onChange={event => setInstanceName(event.target.value)}
            required
            value={instanceName}
          />
          <p className="text-xs text-muted-foreground" id="setup-name-hint">Shown on the sign-in page, so people know they're in the right place.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="setup-email">Your email</Label>
          <Input
            autoComplete="email"
            id="setup-email"
            onChange={event => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="setup-password">Password</Label>
          <Input
            aria-describedby="setup-password-hint"
            autoComplete="new-password"
            id="setup-password"
            minLength={8}
            onChange={event => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
          <p className="text-xs text-muted-foreground" id="setup-password-hint">At least 8 characters.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="setup-password-confirm">Confirm password</Label>
          <Input
            aria-describedby={showMismatch ? "setup-password-mismatch" : undefined}
            aria-invalid={showMismatch}
            autoComplete="new-password"
            id="setup-password-confirm"
            onBlur={() => setHasCheckedPasswords(true)}
            onChange={event => setConfirmPassword(event.target.value)}
            ref={confirmPasswordRef}
            required
            type="password"
            value={confirmPassword}
          />
          {showMismatch
            ? <p className="text-xs text-destructive" id="setup-password-mismatch" role="alert">The passwords don't match.</p>
            : null}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="setup-poll">Check feeds every (minutes)</Label>
          <Input
            aria-describedby="setup-poll-hint"
            id="setup-poll"
            inputMode="numeric"
            min={5}
            onChange={event => setDefaultPollMinutes(event.target.value)}
            required
            type="number"
            value={defaultPollMinutes}
          />
          <p className="text-xs text-muted-foreground" id="setup-poll-hint">At least 5. You can change this later in Settings.</p>
        </div>
        <FormError error={setupMutation.error} />
        <Button disabled={setupMutation.isPending} type="submit">
          {setupMutation.isPending ? "Creating..." : "Create account"}
        </Button>
      </form>
    </AuthCard>
  );
}
