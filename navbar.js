import { auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

export function initNavbar() {
    const navbarEl = document.getElementById("main-navbar");
    if (!navbarEl) return;

    navbarEl.innerHTML = `
        <a href="index.html" class="logo fanry-logo">Fanry</a>
        <div class="nav-icons-group">
            <a href="dashboard.html" id="nav-profile-link" class="nav-icon-btn" title="Мой профиль">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                    <circle cx="12" cy="7" r="4"></circle>
                </svg>
            </a>

            <div class="settings-dropdown-wrapper">
                <button type="button" id="nav-settings-btn" class="nav-icon-btn" title="Настройки и меню">
                    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="3"></circle>
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                    </svg>
                </button>

                <div id="nav-settings-menu" class="settings-dropdown-menu"></div>
            </div>
        </div>
    `;

    const profileLink = document.getElementById("nav-profile-link");
    const settingsBtn = document.getElementById("nav-settings-btn");
    const settingsMenu = document.getElementById("nav-settings-menu");

    settingsBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        settingsMenu.classList.toggle("open");
    });

    document.addEventListener("click", (e) => {
        if (!settingsMenu.contains(e.target) && e.target !== settingsBtn) {
            settingsMenu.classList.remove("open");
        }
    });

    onAuthStateChanged(auth, (user) => {
        if (user) {
            profileLink.href = "dashboard.html";
            profileLink.title = "Мой профиль";

            settingsMenu.innerHTML = `
                <a href="index.html" class="dropdown-item">📚 Библиотека новелл</a>
                <a href="dashboard.html" class="dropdown-item">👤 Профиль и студия</a>
                <a href="editor.html" class="dropdown-item">✍️ Создать новеллу</a>
                <div class="dropdown-divider"></div>
                <button type="button" id="dropdown-logout-btn" class="dropdown-item dropdown-danger">🚪 Выйти из аккаунта</button>
            `;

            document.getElementById("dropdown-logout-btn").addEventListener("click", async () => {
                await signOut(auth);
                window.location.href = "index.html";
            });
        } else {
            profileLink.href = "login.html";
            profileLink.title = "Войти в аккаунт";

            settingsMenu.innerHTML = `
                <a href="login.html" class="dropdown-item">🔑 Войти в аккаунт</a>
                <a href="login.html" class="dropdown-item">✨ Регистрация</a>
                <div class="dropdown-divider"></div>
                <a href="index.html" class="dropdown-item">📚 Библиотека новелл</a>
            `;
        }
    });
}