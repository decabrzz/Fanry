import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { collection, getDocs, orderBy, query } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

let toatePovestile = [];
let genSelectat = "Toate";
let utilizatorCurent = null;

const navActions = document.getElementById("nav-actions");
const createCtaBtn = document.getElementById("create-cta-btn");
const searchInput = document.getElementById("search-input");
const storiesGrid = document.getElementById("public-stories-grid");

// 1. Verificăm dacă vizitatorul este logat (fără să-l blocăm!)
onAuthStateChanged(auth, (user) => {
    utilizatorCurent = user;

    if (user) {
        const nume = user.displayName || user.email.split("@")[0];
        navActions.innerHTML = `
            <a href="dashboard.html" class="user-badge" style="text-decoration: none;">👤 ${nume}</a>
            <button id="home-logout-btn" class="btn-logout">Ieșire</button>
        `;
        document.getElementById("home-logout-btn").addEventListener("click", async () => {
            await signOut(auth);
            window.location.reload();
        });
    } else {
        navActions.innerHTML = `
            <a href="login.html" class="btn-logout" style="text-decoration: none;">Intră în cont</a>
            <a href="login.html" class="btn-primary" style="width: auto; padding: 8px 16px; text-decoration: none;">Înregistrare</a>
        `;
    }
});

// 2. Butonul „Creează o poveste” cere logarea doar dacă nu ești logat
createCtaBtn.addEventListener("click", () => {
    if (utilizatorCurent) {
        window.location.href = "editor.html";
    } else {
        window.location.href = "login.html?redirect=editor";
    }
});

// 3. Încărcăm poveștile publice din Firestore
async function incarcaPovestiPublice() {
    try {
        const q = query(collection(db, "stories"), orderBy("createdAt", "desc"));
        const snapshot = await getDocs(q);

        toatePovestile = [];
        snapshot.forEach((doc) => {
            toatePovestile.push({ id: doc.id, ...doc.data() });
        });

        afiseazaPovesti();
    } catch (err) {
        console.error(err);
        storiesGrid.innerHTML = `<p class="error-msg">Nu s-au putut încărca poveștile: ${err.message}</p>`;
    }
}

// 4. Filtrare și afișare carduri
function afiseazaPovesti() {
    const termenCautare = searchInput.value.toLowerCase().trim();

    const filtrate = toatePovestile.filter((poveste) => {
        const potrivesteGen = genSelectat === "Toate" || poveste.genre === genSelectat;
        const potrivesteText =
            poveste.title.toLowerCase().includes(termenCautare) ||
            poveste.authorName.toLowerCase().includes(termenCautare) ||
            (poveste.description && poveste.description.toLowerCase().includes(termenCautare));

        return potrivesteGen && potrivesteText;
    });

    if (filtrate.length === 0) {
        storiesGrid.innerHTML = `<p class="empty-state">Nu am găsit nicio poveste care să corespundă căutării.</p>`;
        return;
    }

    storiesGrid.innerHTML = filtrate
        .map((story) => {
            // Verificăm dacă există progres salvat în localStorage pentru această poveste
            let progres = null;
            try {
                const raw = localStorage.getItem(`storycraft_progress_${story.id}`);
                if (raw) progres = JSON.parse(raw);
            } catch {}

            const areProgresActiv = progres && !progres.finished && (progres.sceneIdx > 0 || progres.stepIdx > 0);
            const textButon = areProgresActiv
                ? `▶ Continuă (Scena ${progres.sceneIdx + 1})`
                : `▶ Citește acum`;

            return `
            <div class="story-item-card" style="display: flex; flex-direction: column; justify-content: space-between;">
                <div>
                    <div class="story-item-top">
                        <span class="genre-pill">${story.genre}</span>
                        <span class="scene-count">${story.scenes?.length || 0} scene</span>
                    </div>
                    <h3 style="font-size: 1.15rem; margin-top: 4px;">${story.title}</h3>
                    <p class="story-meta">de <strong>${story.authorName}</strong></p>
                    <p class="story-desc-preview">${story.description}</p>
                </div>
                <div style="display: flex; gap: 8px; margin-top: 16px;">
                    <a href="player.html?id=${story.id}" class="btn-primary" style="text-align: center; text-decoration: none; flex: 1;">
                        ${textButon}
                    </a>
                    ${areProgresActiv ? `
                        <a href="player.html?id=${story.id}&restart=1" class="btn-logout" style="text-decoration: none; display: flex; align-items: center;" title="Începe de la zero">
                            ↺
                        </a>
                    ` : ""}
                </div>
            </div>
            `;
        })
        .join("");
}

// Evenimente pentru căutare și butoanele de gen
searchInput.addEventListener("input", afiseazaPovesti);

document.querySelectorAll(".filter-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".filter-chip").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        genSelectat = btn.dataset.genre;
        afiseazaPovesti();
    });
});

incarcaPovestiPublice();