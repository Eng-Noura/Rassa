import { Suspense } from "react";
import { LoginForm } from "@/features/auth/login-form";

export default function LoginPage() {
  return (
    <div className="w-full max-w-md">
      <div className="mb-6 rounded-xl bg-white px-6 py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/rassa-logo.png" alt="Rassa Nesting Solutions" className="h-auto w-full" />
      </div>
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
