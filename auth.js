
import { auth } from "./firebase.js";

import {
  GoogleAuthProvider,
  signInWithRedirect,
  getRedirectResult,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber
} from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";

const authScreen = document.getElementById("authScreen");
const appShell = document.getElementById("appShell");

const googleLoginBtn = document.getElementById("googleLoginBtn");
const phoneLoginForm = document.getElementById("phoneLoginForm");
const phoneNumber = document.getElementById("phoneNumber");
const sendCodeBtn = document.getElementById("sendCodeBtn");

const smsCodeForm = document.getElementById("smsCodeForm");
const smsCode = document.getElementById("smsCode");
const verifyCodeBtn = document.getElementById("verifyCodeBtn");

const authMessage = document.getElementById("authMessage");

let recaptchaVerifier = null;
let confirmationResult = null;

function showMessage(message) {
  authMessage.textContent = message;
}

function setLoading(button, loading, originalText) {
  button.disabled = loading;
  button.textContent = loading ? "Veuillez patienter..." : originalText;
}

function showApp(user) {
  if (user) {
    authScreen.hidden = true;
    appShell.hidden = false;
  } else {
    authScreen.hidden = false;
    appShell.hidden = true;
  }
}

function getFriendlyError(error) {
  const code = error?.code || "";

  const messages = {
    "auth/popup-blocked": "Tsy nahomby ny fidirana. Andramo indray.",
    "auth/unauthorized-domain": "Tsy mbola nekena ao amin'ny Firebase ity domaine ity.",
    "auth/invalid-phone-number": "Diso ny laharana téléphone. Ampiasao ny +261.",
    "auth/invalid-verification-code": "Diso ny kaody SMS nampidirinao.",
    "auth/code-expired": "Lany daty ny kaody SMS. Mangataha kaody vaovao.",
    "auth/too-many-requests": "Be loatra ny fangatahana. Andraso kely.",
    "auth/quota-exceeded": "Nahatratra ny fetra SMS an'ny Firebase.",
    "auth/network-request-failed": "Jereo ny connexion Internet-nao."
  };

  return messages[code] || "Nisy olana: " + (error?.message || "Andramo indray.");
}

// =====================================
// GOOGLE LOGIN
// =====================================

googleLoginBtn.addEventListener("click", async () => {
  const provider = new GoogleAuthProvider();

  provider.setCustomParameters({
    prompt: "select_account"
  });

  try {
    googleLoginBtn.disabled = true;
    showMessage("Manokatra Google...");

    await signInWithRedirect(auth, provider);

  } catch (error) {
    showMessage(getFriendlyError(error));
    googleLoginBtn.disabled = false;
  }
});

// =====================================
// GOOGLE REDIRECT RESULT
// =====================================

try {
  await getRedirectResult(auth);
} catch (error) {
  showMessage(getFriendlyError(error));
}

// =====================================
// RECAPTCHA
// =====================================

function createRecaptcha() {
  if (recaptchaVerifier) {
    return recaptchaVerifier;
  }

  recaptchaVerifier = new RecaptchaVerifier(
    auth,
    "recaptcha-container",
    {
      size: "normal"
    }
  );

  return recaptchaVerifier;
}

function resetRecaptcha() {
  if (recaptchaVerifier) {
    recaptchaVerifier.clear();
    recaptchaVerifier = null;
  }
}

// =====================================
// PHONE LOGIN - SEND SMS
// =====================================

phoneLoginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const number = phoneNumber.value.trim();

  if (!number.startsWith("+")) {
    showMessage("Ampidiro amin'ny endrika iraisam-pirenena ny numéro. Ohatra: +261340000000");
    return;
  }

  try {
    setLoading(sendCodeBtn, true, "Mandefa kaody SMS...");

    const verifier = createRecaptcha();

    confirmationResult = await signInWithPhoneNumber(
      auth,
      number,
      verifier
    );

    smsCodeForm.hidden = false;

    showMessage("Nalefa ny kaody SMS. Jereo ny téléphone-nao.");

  } catch (error) {
    resetRecaptcha();
    showMessage(getFriendlyError(error));

  } finally {
    setLoading(sendCodeBtn, false, "Mandefa kaody SMS");
  }
});

// =====================================
// PHONE LOGIN - VERIFY SMS
// =====================================

smsCodeForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!confirmationResult) {
    showMessage("Mangataha kaody SMS aloha.");
    return;
  }

  const code = smsCode.value.trim();

  if (!code) {
    showMessage("Ampidiro ny kaody SMS.");
    return;
  }

  try {
    setLoading(verifyCodeBtn, true, "Hamarino ny kaody...");

    await confirmationResult.confirm(code);

    showMessage("Tafiditra soa aman-tsara!");

  } catch (error) {
    showMessage(getFriendlyError(error));

  } finally {
    setLoading(verifyCodeBtn, false, "Hamarino ny kaody");
  }
});

// =====================================
// AUTH STATE
// =====================================

onAuthStateChanged(auth, (user) => {
  showApp(user);
});
