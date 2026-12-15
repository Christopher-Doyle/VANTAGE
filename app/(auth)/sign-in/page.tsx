import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="auth-page">
      <h1>Sign in</h1>
    </main>
  );
}
