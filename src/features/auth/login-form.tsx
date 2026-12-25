"use client";
import * as React from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, AlertCircle } from "lucide-react";

export function LoginForm() {
  const params = useSearchParams();
  const [loading, setLoading] = React.useState(false);

  return (
    <Card className="border-white/10 bg-white shadow-xl">
      <CardHeader>
        <CardTitle className="text-base">Sign in to your account</CardTitle>
        <CardDescription>Use your Google account to continue.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {params.get("error") && (
          <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" /> Sign-in was not completed.
          </div>
        )}
        <Button
          className="w-full"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            signIn("google", { callbackUrl: params.get("callbackUrl") || "/projects" });
          }}
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Sign in with Google
        </Button>
      </CardContent>
    </Card>
  );
}
