import { SignIn, SignUp } from "@clerk/react";
import { Mountain } from "lucide-react";

export default function AuthPage({ mode }: { mode: "sign-in" | "sign-up" }) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-6xl items-center justify-center gap-12 px-4 py-10">
      <div className="hidden max-w-sm lg:block">
        <Mountain className="size-10 text-primary" />
        <h1 className="mt-4 font-heading text-3xl font-semibold">Save treks, set alerts, plan faster.</h1>
        <p className="mt-2 text-muted-foreground">An account is optional — browsing, search and organizer contacts are open to everyone.</p>
      </div>
      <div className="flex items-center justify-center" data-testid={`${mode}-page`}>
        {mode === "sign-in" ? <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /> : <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" />}
      </div>
    </div>
  );
}
