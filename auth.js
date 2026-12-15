import { auth, googleProvider } from "./firebase-config.js";
import { initNavbar } from "./navbar.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signInWithPopup,
    updateProfile,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

const estePaginaLogin = window.location.pathname.endsWith("login.html");
const params = new URLSearchParams(window.location.search);
const redirectTarget = params.get("redirect");

initNavbar();

onAuthStateChanged(auth, (user) => {
    if (user) {
        if (estePaginaLogin) {
            if (redirectTarget === "editor") {
                window.location.href = "editor.html";
            } else {
                window.location.href = "dashboard.html";
            }
        }
    } else {
        if (!estePaginaLogin) {
            window.location.href = "login.html";
        }
    }
});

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

    tabLogin.addEventListener("click", () => {
        modInregistrare = false;
        tabLogin.classList.add("active");
        tabRegister.classList.remove("active");
        groupUsername.style.display = "none";
        authTitle.innerText = "С возвращением";
        submitBtn.innerText = "Войти в аккаунт";
        errorMsg.innerText = "";
    });

    tabRegister.addEventListener("click", () => {
        modInregistrare = true;
        tabRegister.classList.add("active");
        tabLogin.classList.remove("active");
        groupUsername.style.display = "block";
        authTitle.innerText = "Создать аккаунт";
        submitBtn.innerText = "Зарегистрироваться";
        errorMsg.innerText = "";
    });

    authForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        errorMsg.innerText = "";

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const username = document.getElementById("username").value.trim();

        try {
            if (modInregistrare) {
                if (!username) {
                    errorMsg.innerText = "Пожалуйста, введите имя автора.";
                    return;
                }
                const cred = await createUserWithEmailAndPassword(auth, email, password);
                await updateProfile(cred.user, { displayName: username });
            } else {
                await signInWithEmailAndPassword(auth, email, password);
            }
        } catch (err) {
            errorMsg.innerText = traduceEroareFirebase(err.code);
        }
    });

    googleBtn.addEventListener("click", async () => {
        errorMsg.innerText = "";
        try {
            await signInWithPopup(auth, googleProvider);
        } catch (err) {
            errorMsg.innerText = traduceEroareFirebase(err.code);
        }
    });
}

function traduceEroareFirebase(cod) {
    switch (cod) {
        case "auth/invalid-credential":
        case "auth/wrong-password":
        case "auth/user-not-found":
            return "Неверный адрес электронной почты или пароль.";
        case "auth/email-already-in-use":
            return "Аккаунт с таким email уже существует.";
        case "auth/weak-password":
            return "Пароль должен содержать не менее 6 символов.";
        case "auth/invalid-email":
            return "Некорректный адрес электронной почты.";
        case "auth/popup-closed-by-user":
            return "Окно входа Google было закрыто до завершения.";
        default:
            return "Произошла ошибка: " + cod;
    }
}