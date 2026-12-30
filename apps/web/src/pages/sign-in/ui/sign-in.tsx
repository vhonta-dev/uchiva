import { useState } from "react";
import { useIntl } from "react-intl";
import {
  freshFirebaseProof,
  type SignInProvider,
} from "@/shared/api/firebase-sign-in";
import { ApiError } from "@/shared/api/request";
import { RequestError } from "@/shared/ui/request-state";

export function SocialSignIn({
  onProof,
  disabled = false,
}: {
  onProof: (proof: string) => Promise<void>;
  disabled?: boolean;
}) {
  const intl = useIntl();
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
          : new ApiError(
              "Could not sign in. Try again.",
              0,
              "FIREBASE_SIGN_IN_FAILED",
            ),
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
        {intl.formatMessage({ id: "app.signIn.google" })}
      </button>
      <button
        className="action w-full"
        type="button"
        disabled={disabled || busy}
        onClick={() => void signIn("apple")}
      >
        {intl.formatMessage({ id: "app.signIn.apple" })}
      </button>
      <p className="text-sm text-muted-foreground">
        {intl.formatMessage({ id: "app.signIn.supportPrefix" })}{" "}
        <a className="underline" href="mailto:info@vhonta.dev">
          {intl.formatMessage({ id: "app.signIn.supportLink" })}
        </a>
        .
      </p>
    </div>
  );
}
