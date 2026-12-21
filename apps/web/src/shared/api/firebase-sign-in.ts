import { initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  OAuthProvider,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import config from "./firebase-config.json";

export type SignInProvider = "google" | "apple";

// Keep Firebase proof in memory only. Uchiva's HttpOnly cookies own the
// application session, including renewal across page reloads.
const auth = initializeAuth(initializeApp(config), {
  persistence: inMemoryPersistence,
  popupRedirectResolver: browserPopupRedirectResolver,
});

export async function freshFirebaseProof(provider: SignInProvider) {
  const socialProvider =
    provider === "google"
      ? new GoogleAuthProvider().setCustomParameters({
          prompt: "select_account",
        })
      : new OAuthProvider("apple.com").addScope("email");
  try {
    const result = await signInWithPopup(auth, socialProvider);
    return await result.user.getIdToken();
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? error.code
        : undefined;
    if (
      code === "auth/popup-closed-by-user" ||
      code === "auth/cancelled-popup-request"
    )
      return undefined;
    if (code === "auth/account-exists-with-different-credential") {
      throw new Error(
        "Sign in using the provider you originally used for Uchiva, or contact support to recover your account.",
      );
    }
    if (
      code === "auth/popup-blocked" ||
      code === "auth/web-storage-unsupported"
    ) {
      throw new Error(
        "Allow sign-in pop-ups and try again. Your browser may have restricted storage for the sign-in domain.",
      );
    }
    throw new Error("Could not complete sign-in. Please try again.");
  } finally {
    await signOut(auth).catch(() => undefined);
  }
}
