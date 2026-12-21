import { useState } from "react";
import {
  freshFirebaseProof,
  type SignInProvider,
} from "@/shared/api/firebase-sign-in";
import { RequestError } from "@/shared/ui/request-state";

export function SocialSignIn({
  onProof,
  disabled = false,
}: {
  onProof: (proof: string) => Promise<void>;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  async function signIn(provider: SignInProvider) {
    setBusy(true);
    setError(undefined);
    try {
      const proof = await freshFirebaseProof(provider);
      if (proof) await onProof(proof);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure
          : new Error("Could not sign in. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {error && <RequestError error={error} />}
      <button
        className="action w-full"
        type="button"
        disabled={disabled || busy}
        onClick={() => void signIn("google")}
      >
        Continue with Google
      </button>
      <button
        className="action w-full"
        type="button"
        disabled={disabled || busy}
        onClick={() => void signIn("apple")}
      >
        Continue with Apple
      </button>
      <p className="text-sm text-muted-foreground">
        Having trouble signing in or linking your account?{" "}
        <a className="underline" href="mailto:info@vhonta.dev">
          Contact Uchiva support
        </a>
        .
      </p>
    </div>
  );
}
