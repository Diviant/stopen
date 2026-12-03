import { initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import type { AccountProfile } from "../shared/types.ts";

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export const ADMIN_EMAIL = "valdiviant@gmail.com";

export function isVerifiedAdminAccount(
  user: Pick<User, "email" | "emailVerified"> | null | undefined,
): boolean {
  return Boolean(user?.emailVerified && user.email && user.email.toLowerCase() === ADMIN_EMAIL);
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  const serialized = JSON.stringify(errInfo);
  console.error("Firestore Error: ", serialized);
  throw new Error(serialized);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration. The Firestore client appears offline.");
    }
    // Permission errors on non-existent test docs are expected under default-deny rules
  }
}

void testConnection();

export function sanitizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed.slice(0, 500);
    }
  } catch {
    return "";
  }
  return "";
}

function defaultDisplayName(user: User): string {
  const base = user.displayName?.trim() || user.email?.split("@")[0] || "Author";
  return base.slice(0, 80);
}

function serializeTimestamp(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === "string") return val;
  return undefined;
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function loginWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function registerWithEmail(email: string, password: string, displayName: string) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = displayName.trim().slice(0, 80) || cred.user.email?.split("@")[0] || "Author";
  await updateProfile(cred.user, { displayName: cleanName });
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Non-fatal if rate-limited immediately on signup; user can resend inside Personal Cabinet
  }
  return cred;
}

export async function resetPassword(email: string) {
  return sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerification(user: User) {
  return sendEmailVerification(user);
}

export async function logoutUser() {
  return signOut(auth);
}

export function buildLocalProfileFallback(user: User, preferredLang: "ru" | "en" = "ru"): AccountProfile {
  return {
    uid: user.uid,
    email: user.email || "",
    displayName: defaultDisplayName(user),
    photoURL: sanitizeHttpUrl(user.photoURL || ""),
    bio: "",
    studioName: "",
    preferredLanguage: preferredLang,
    defaultNarrationLanguage: preferredLang,
    defaultVoiceId: "Charon",
    role: isVerifiedAdminAccount(user) ? "admin" : "user",
  };
}

export async function loadOrCreateUserProfile(
  user: User,
  preferredLang: "ru" | "en" = "ru",
): Promise<AccountProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  const verifiedAdmin = isVerifiedAdminAccount(user);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      if (verifiedAdmin && data.role !== "admin") {
        try {
          await updateDoc(ref, { role: "admin", updatedAt: serverTimestamp() });
        } catch (promoteErr) {
          handleFirestoreError(promoteErr, OperationType.UPDATE, path);
        }
      }
      return {
        uid: String(data.uid || user.uid),
        email: String(data.email || user.email || ""),
        displayName: String(data.displayName || defaultDisplayName(user)),
        photoURL: sanitizeHttpUrl(String(data.photoURL || "")),
        bio: String(data.bio || ""),
        studioName: String(data.studioName || ""),
        preferredLanguage: data.preferredLanguage === "en" ? "en" : "ru",
        defaultNarrationLanguage: data.defaultNarrationLanguage === "en" ? "en" : "ru",
        defaultVoiceId: String(data.defaultVoiceId || "Charon"),
        role: verifiedAdmin || data.role === "admin" ? "admin" : "user",
        createdAt: serializeTimestamp(data.createdAt),
        updatedAt: serializeTimestamp(data.updatedAt),
      };
    }

    // Firestore rules require verified email + exact schema keys on create (initial role == 'user')
    if (user.emailVerified && user.email) {
      const payload = {
        uid: user.uid,
        email: user.email,
        displayName: defaultDisplayName(user),
        photoURL: sanitizeHttpUrl(user.photoURL || ""),
        bio: "",
        studioName: "",
        preferredLanguage: preferredLang,
        defaultNarrationLanguage: preferredLang,
        defaultVoiceId: "Charon",
        role: "user" as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(ref, payload);
        if (verifiedAdmin) {
          await updateDoc(ref, { role: "admin", updatedAt: serverTimestamp() });
        }
      } catch (writeErr) {
        handleFirestoreError(writeErr, OperationType.CREATE, path);
      }
      return {
        ...payload,
        role: verifiedAdmin ? "admin" : "user",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    return buildLocalProfileFallback(user, preferredLang);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserProfile(
  user: User,
  updates: Pick<
    AccountProfile,
    "displayName" | "photoURL" | "bio" | "studioName" | "preferredLanguage" | "defaultNarrationLanguage" | "defaultVoiceId"
  >,
): Promise<AccountProfile> {
  const cleanPhoto = sanitizeHttpUrl(updates.photoURL);
  const cleanDisplayName = updates.displayName.trim().slice(0, 80) || defaultDisplayName(user);
  const cleanStudio = updates.studioName.trim().slice(0, 100);
  const cleanBio = updates.bio.trim().slice(0, 500);
  const cleanVoice = updates.defaultVoiceId.trim().slice(0, 40) || "Charon";

  if (auth.currentUser && auth.currentUser.uid === user.uid) {
    try {
      await updateProfile(auth.currentUser, {
        displayName: cleanDisplayName,
        photoURL: cleanPhoto || undefined,
      });
    } catch {
      // Auth profile mirror update is best-effort
    }
  }

  if (!user.emailVerified) {
    return {
      ...buildLocalProfileFallback(user, updates.preferredLanguage),
      displayName: cleanDisplayName,
      photoURL: cleanPhoto,
      studioName: cleanStudio,
      bio: cleanBio,
      preferredLanguage: updates.preferredLanguage,
      defaultNarrationLanguage: updates.defaultNarrationLanguage,
      defaultVoiceId: cleanVoice,
      updatedAt: new Date().toISOString(),
    };
  }

  const verifiedAdmin = isVerifiedAdminAccount(user);
  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: user.uid,
        email: user.email || "",
        displayName: cleanDisplayName,
        photoURL: cleanPhoto,
        bio: cleanBio,
        studioName: cleanStudio,
        preferredLanguage: updates.preferredLanguage,
        defaultNarrationLanguage: updates.defaultNarrationLanguage,
        defaultVoiceId: cleanVoice,
        role: "user" as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      if (verifiedAdmin) {
        await updateDoc(ref, { role: "admin", updatedAt: serverTimestamp() });
      }
      return {
        ...payload,
        role: verifiedAdmin ? "admin" : "user",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    const prev = snap.data() as Record<string, unknown>;
    const patch = {
      displayName: cleanDisplayName,
      photoURL: cleanPhoto,
      bio: cleanBio,
      studioName: cleanStudio,
      preferredLanguage: updates.preferredLanguage,
      defaultNarrationLanguage: updates.defaultNarrationLanguage,
      defaultVoiceId: cleanVoice,
      ...(verifiedAdmin && prev.role !== "admin" ? { role: "admin" } : {}),
      updatedAt: serverTimestamp(),
    };
    await updateDoc(ref, patch);
    return {
      uid: user.uid,
      email: String(prev.email || user.email || ""),
      displayName: cleanDisplayName,
      photoURL: cleanPhoto,
      bio: cleanBio,
      studioName: cleanStudio,
      preferredLanguage: updates.preferredLanguage,
      defaultNarrationLanguage: updates.defaultNarrationLanguage,
      defaultVoiceId: cleanVoice,
      role: verifiedAdmin || prev.role === "admin" ? "admin" : "user",
      createdAt: serializeTimestamp(prev.createdAt),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
