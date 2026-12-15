import { auth, googleProvider } from "./firebase-config.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signInWithPopup,
    updateProfile,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

const estePaginaLogin = window.location.pathname.endsWith("login.html");
const params = new URLSearchParams(window.location.search);
const redirectTarget = params.get("redirect");

// 1. VERIFICARE AUTOMATĂ A STĂRII DE AUTENTIFICARE
onAuthStateChanged(auth, (user) => {
    if (user) {
        // Utilizatorul ESTE logat
        if (estePaginaLogin) {
            if (redirectTarget === "editor") {
                window.location.href = "editor.html";
            } else {
                window.location.href = "dashboard.html";
            }
        } else {
            const nume = user.displayName || user.email.split("@")[0];
            const userDisplay = document.getElementById("user-display");
            const welcomeText = document.getElementById("welcome-text");
            if (userDisplay) userDisplay.innerText = `👤 ${nume}`;
            if (welcomeText) welcomeText.innerText = `Salut, ${nume}!`;
        }
    } else {
        // Utilizatorul NU este logat -> îl trimitem la login.html dacă încearcă să intre în dashboard/editor
        if (!estePaginaLogin) {
            window.location.href = "login.html";
        }
    }
});

// 2. LOGICA PENTRU PAGINA DE LOGIN / REGISTER (index.html)
if (estePaginaLogin) {
    let modInregistrare = false;

    const tabLogin = document.getElementById("tab-login");
    const tabRegister = document.getElementById("tab-register");
    const groupUsername = document.getElementById("group-username");
    const authTitle = document.getElementById("auth-title");
    const submitBtn = document.getElementById("submit-btn");
    const errorMsg = document.getElementById("auth-error");
    const authForm = document.getElementById("auth-form");
    const googleBtn = document.getElementById("google-btn");

    // Schimbare între Login și Cont Nou
    tabLogin.addEventListener("click", () => {
        modInregistrare = false;
        tabLogin.classList.add("active");
        tabRegister.classList.remove("active");
        groupUsername.style.display = "none";
        authTitle.innerText = "Bine ai revenit";
        submitBtn.innerText = "Intră în cont";
        errorMsg.innerText = "";
    });

    tabRegister.addEventListener("click", () => {
        modInregistrare = true;
        tabRegister.classList.add("active");
        tabLogin.classList.remove("active");
        groupUsername.style.display = "block";
        authTitle.innerText = "Creează un cont";
        submitBtn.innerText = "Înregistrează-te";
        errorMsg.innerText = "";
    });

    // Trimitere formular Email/Parolă
    authForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        errorMsg.innerText = "";

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const username = document.getElementById("username").value.trim();

        try {
            if (modInregistrare) {
                if (!username) {
                    errorMsg.innerText = "Te rugăm să introduci un nume de autor.";
                    return;
                }
                const cred = await createUserWithEmailAndPassword(auth, email, password);
                await updateProfile(cred.user, { displayName: username });
            } else {
                await signInWithEmailAndPassword(auth, email, password);
            }
            // Redirecționarea se face automat prin onAuthStateChanged
        } catch (err) {
            errorMsg.innerText = traduceEroareFirebase(err.code);
        }
    });

    // Login cu Google
    googleBtn.addEventListener("click", async () => {
        errorMsg.innerText = "";
        try {
            await signInWithPopup(auth, googleProvider);
        } catch (err) {
            errorMsg.innerText = traduceEroareFirebase(err.code);
        }
    });
}

// 3. LOGICA PENTRU DECONECTARE (dashboard.html)
const logoutBtn = document.getElementById("logout-btn");
if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
        await signOut(auth);
        window.location.href = "index.html";
    });
}

// Traducere erori Firebase în română
function traduceEroareFirebase(cod) {
    switch (cod) {
        case "auth/invalid-credential":
        case "auth/wrong-password":
        case "auth/user-not-found":
            return "Email sau parolă incorectă.";
        case "auth/email-already-in-use":
            return "Există deja un cont cu acest email.";
        case "auth/weak-password":
            return "Parola trebuie să aibă cel puțin 6 caractere.";
        case "auth/invalid-email":
            return "Adresa de email nu este validă.";
        case "auth/popup-closed-by-user":
            return "Fereastra Google a fost închisă înainte de finalizare.";
        default:
            return "A apărut o eroare: " + cod;
    }
}