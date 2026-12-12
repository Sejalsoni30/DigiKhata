import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
  writeBatch,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

let firebaseApp = null;
let firebaseAuth = null;
let firestoreDb = null;
let googleProvider = null;

if (isFirebaseConfigured) {
  firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
  firebaseAuth = getAuth(firebaseApp);
  firestoreDb = getFirestore(firebaseApp);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: "select_account" });
}

export function getFirebaseAuth() {
  return firebaseAuth;
}

export function getFirestoreDb() {
  return firestoreDb;
}

export function subscribeToFirebaseAuth(callback) {
  if (!firebaseAuth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(firebaseAuth, callback);
}

export async function signInWithGooglePopup() {
  if (!firebaseAuth || !googleProvider) {
    throw new Error("Firebase Google Sign-In is not configured in frontend environment variables.");
  }
  const credential = await signInWithPopup(firebaseAuth, googleProvider);
  const idToken = await credential.user.getIdToken();
  return { user: credential.user, idToken };
}

export async function signInWithFirebaseEmail(email, password) {
  if (!firebaseAuth) {
    throw new Error("Firebase Authentication is not configured in frontend environment variables.");
  }
  const credential = await signInWithEmailAndPassword(firebaseAuth, email, password);
  const idToken = await credential.user.getIdToken();
  return { user: credential.user, idToken };
}

export async function registerWithFirebaseEmail(email, password, displayName = "") {
  if (!firebaseAuth) {
    throw new Error("Firebase Authentication is not configured in frontend environment variables.");
  }
  const credential = await createUserWithEmailAndPassword(firebaseAuth, email, password);
  const cleanName = displayName.trim();
  if (cleanName) {
    await updateProfile(credential.user, { displayName: cleanName });
  }
  const idToken = await credential.user.getIdToken(true);
  return { user: credential.user, idToken };
}

export async function signOutFirebase() {
  if (firebaseAuth?.currentUser) {
    await signOut(firebaseAuth);
  }
}

export function getFirebaseFriendlyError(error) {
  const code = error?.code || "";
  switch (code) {
    case "auth/popup-closed-by-user":
      return "Google sign-in popup was closed before completing login.";
    case "auth/popup-blocked":
      return "Popup was blocked by your browser. Please allow popups for this site and try again.";
    case "auth/operation-not-allowed":
      return "This sign-in provider is not enabled yet in Firebase Console -> Authentication -> Sign-in method.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized yet in Firebase Console -> Authentication -> Settings -> Authorized domains.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Switch to Sign in instead.";
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    default:
      return error?.message || "Authentication failed. Please try again.";
  }
}

/**
 * Mirror the active shopkeeper's dashboard snapshot to Cloud Firestore (`shops/{uid}/...`).
 * SQLite remains the authoritative financial source of truth; Firestore sync never blocks the UI.
 */
export async function syncDashboardToFirestore(uid, shopInfo, dashboard) {
  if (!firestoreDb || !uid || !dashboard) {
    return { synced: false, reason: "not_signed_in" };
  }
  try {
    const batch = writeBatch(firestoreDb);
    const nowIso = new Date().toISOString();

    const shopRef = doc(firestoreDb, "shops", uid);
    batch.set(
      shopRef,
      {
        shop_id: shopInfo?.id ?? null,
        email: shopInfo?.email ?? "",
        name: shopInfo?.name ?? "",
        shop_name: shopInfo?.shop_name ?? "",
        summary: dashboard.summary || {},
        updated_at: nowIso,
      },
      { merge: true }
    );

    const customers = Array.isArray(dashboard.customers) ? dashboard.customers : [];
    for (const c of customers) {
      const custRef = doc(firestoreDb, "shops", uid, "customers", String(c.id));
      batch.set(
        custRef,
        {
          id: c.id,
          name: c.name,
          aliases: c.aliases || [],
          phone_masked: c.phone_masked || "",
          notes: c.notes || "",
          balance: c.balance ?? 0,
          total_debits: c.total_debits ?? 0,
          total_credits: c.total_credits ?? 0,
          last_debit_at: c.last_debit_at || null,
          last_payment_at: c.last_payment_at || null,
          days_since_last_payment: c.days_since_last_payment ?? null,
          updated_at: nowIso,
        },
        { merge: true }
      );
    }

    const orders = Array.isArray(dashboard.today_orders) ? dashboard.today_orders : [];
    for (const o of orders) {
      const orderRef = doc(firestoreDb, "shops", uid, "orders", String(o.id));
      batch.set(
        orderRef,
        {
          id: o.id,
          customer_id: o.customer_id,
          customer_name: o.customer_name || "",
          total_amount: o.total_amount ?? 0,
          payment_status: o.payment_status || "credit",
          created_at: o.created_at || nowIso,
          updated_at: nowIso,
        },
        { merge: true }
      );
    }

    await batch.commit();
    return { synced: true, count: customers.length + orders.length };
  } catch (err) {
    return { synced: false, reason: err?.code || err?.message || "firestore_error" };
  }
}

function cleanForFirestore(obj) {
  return Object.fromEntries(
    Object.entries(obj || {}).filter(([, value]) => value !== undefined)
  );
}

/**
 * Mirror a customer's full orders & ledger entries snapshot to Cloud Firestore.
 */
export async function syncCustomerDetailToFirestore(uid, detail) {
  if (!firestoreDb || !uid || !detail?.customer) {
    return { synced: false, reason: "not_signed_in" };
  }
  try {
    const batch = writeBatch(firestoreDb);
    const nowIso = new Date().toISOString();
    const c = cleanForFirestore(detail.customer);

    batch.set(
      doc(firestoreDb, "shops", uid, "customers", String(c.id)),
      {
        ...c,
        updated_at: nowIso,
      },
      { merge: true }
    );

    for (const o of detail.orders || []) {
      batch.set(
        doc(firestoreDb, "shops", uid, "orders", String(o.id)),
        { ...cleanForFirestore(o), updated_at: nowIso },
        { merge: true }
      );
    }

    for (const entry of detail.ledger_entries || []) {
      batch.set(
        doc(firestoreDb, "shops", uid, "ledger_entries", String(entry.id)),
        { ...cleanForFirestore(entry), updated_at: nowIso },
        { merge: true }
      );
    }

    await batch.commit();
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: err?.code || err?.message || "firestore_error" };
  }
}

/**
 * Delete this shopkeeper's Firestore mirror docs when "Forget Me" is confirmed.
 */
export async function clearShopFirestore(uid) {
  if (!firestoreDb || !uid) {
    return { cleared: false };
  }
  try {
    const subcollections = ["customers", "orders", "ledger_entries"];
    for (const sub of subcollections) {
      const snap = await getDocs(collection(firestoreDb, "shops", uid, sub));
      if (!snap.empty) {
        const batch = writeBatch(firestoreDb);
        snap.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
      }
    }
    await deleteDoc(doc(firestoreDb, "shops", uid));
    return { cleared: true };
  } catch (err) {
    return { cleared: false, reason: err?.code || err?.message || "firestore_error" };
  }
}
