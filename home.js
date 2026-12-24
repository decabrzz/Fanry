import { auth, db } from "./firebase-config.js";
import { initNavbar } from "./navbar.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { collection, getDocs, orderBy, query } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

initNavbar();

let toatePovestile = [];
let utilizatorCurent = null;
let povesteSelectataPentruRestart = null;
let povesteDeschisaInDetail = null;

let activeSectionTab = "ALL";

let activeFilters = {
    genres: new Set(),
    statuses: new Set(),
    onlyLiked: false
};

// Нормализация старых и новых названий жанров на русский язык
function traduceGen(genRaw) {
    const map = {
        "Romantism": "Романтика",
        "Fantasy": "Фэнтези",
        "Mister / Thriller": "Мистика / Триллер",
        "Dramă": "Драма"
    };
    return map[genRaw] || genRaw || "Драма";
}

const createCtaBtn = document.getElementById("create-cta-btn");
const searchInput = document.getElementById("search-input");
const toggleFilterBtn = document.getElementById("toggle-filter-btn");
const activeFilterDot = document.getElementById("active-filter-dot");
const filterDashboardPanel = document.getElementById("filter-dashboard-panel");
const clearAllFiltersBtn = document.getElementById("clear-all-filters-btn");
const sectionsFeedContainer = document.getElementById("sections-feed-container");

const detailOverlay = document.getElementById("novel-detail-overlay");
const closeDetailBtn = document.getElementById("close-detail-overlay");
const detailHeartBtn = document.getElementById("detail-heart-btn");
const detailStatusBadge = document.getElementById("detail-status-badge");
const detailProgressPill = document.getElementById("detail-progress-pill");
const detailChapterInfo = document.getElementById("detail-chapter-info");
const detailTitle = document.getElementById("detail-title");
const detailAuthor = document.getElementById("detail-author");
const detailDescription = document.getElementById("detail-description");
const detailActionBtn = document.getElementById("detail-action-btn");
const detailRestartBtn = document.getElementById("detail-restart-btn");

const restartModal = document.getElementById("restart-modal");
const closeRestartModalBtn = document.getElementById("close-restart-modal");
const restartSubtitleEl = document.getElementById("restart-modal-subtitle");
const btnRestartLastChapter = document.getElementById("btn-restart-last-chapter");
const btnRestartWholeStory = document.getElementById("btn-restart-whole-story");

onAuthStateChanged(auth, (user) => {
    utilizatorCurent = user;
});

createCtaBtn.addEventListener("click", () => {
    if (utilizatorCurent) {
        window.location.href = "editor.html";
    } else {
        window.location.href = "login.html?redirect=editor";
    }
});

toggleFilterBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = filterDashboardPanel.style.display === "none";
    filterDashboardPanel.style.display = isHidden ? "block" : "none";
    toggleFilterBtn.classList.toggle("active", isHidden);
});

document.querySelectorAll(".filter-tag-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        const type = btn.dataset.filterType;
        const val = btn.dataset.value;

        if (type === "genre") {
            if (activeFilters.genres.has(val)) {
                activeFilters.genres.delete(val);
                btn.classList.remove("selected");
            } else {
                activeFilters.genres.add(val);
                btn.classList.add("selected");
            }
        } else if (type === "status") {
            if (activeFilters.statuses.has(val)) {
                activeFilters.statuses.delete(val);
                btn.classList.remove("selected");
            } else {
                activeFilters.statuses.add(val);
                btn.classList.add("selected");
            }
        } else if (type === "liked") {
            activeFilters.onlyLiked = !activeFilters.onlyLiked;
            btn.classList.toggle("selected", activeFilters.onlyLiked);
        }

        actualizeazaIndicatorFiltre();
        afiseazaContinutPagina();
    });
});

function reseteazaToateFiltrele() {
    searchInput.value = "";
    activeFilters.genres.clear();
    activeFilters.statuses.clear();
    activeFilters.onlyLiked = false;

    document.querySelectorAll(".filter-tag-btn").forEach(btn => btn.classList.remove("selected"));
    actualizeazaIndicatorFiltre();
    afiseazaContinutPagina();
}

clearAllFiltersBtn.addEventListener("click", reseteazaToateFiltrele);

function areFiltreSauCautareActive() {
    return (
        searchInput.value.trim().length > 0 ||
        activeFilters.genres.size > 0 ||
        activeFilters.statuses.size > 0 ||
        activeFilters.onlyLiked
    );
}

function actualizeazaIndicatorFiltre() {
    const hasFilter =
        activeFilters.genres.size > 0 ||
        activeFilters.statuses.size > 0 ||
        activeFilters.onlyLiked;
    activeFilterDot.style.display = hasFilter ? "block" : "none";
}

function getFavorites() {
    try {
        return JSON.parse(localStorage.getItem("storycraft_favorites") || "[]");
    } catch {
        return [];
    }
}

function toggleFavorite(storyId) {
    const favs = getFavorites();
    const idx = favs.indexOf(storyId);
    if (idx === -1) {
        favs.push(storyId);
    } else {
        favs.splice(idx, 1);
    }
    localStorage.setItem("storycraft_favorites", JSON.stringify(favs));

    if (activeSectionTab === "LIKED" && favs.length === 0) {
        activeSectionTab = "ALL";
    }

    afiseazaContinutPagina();

    if (povesteDeschisaInDetail && povesteDeschisaInDetail.id === storyId) {
        actualizeazaInimioaraDetail(storyId);
    }
}

function actualizeazaInimioaraDetail(storyId) {
    const esteFavorit = getFavorites().includes(storyId);
    detailHeartBtn.innerText = esteFavorit ? "♥" : "♡";
    detailHeartBtn.classList.toggle("liked", esteFavorit);
}

function calculeazaStareNuvela(story) {
    const totalChapters = Math.max(1, Number(story.totalChapters) || 1);
    const scenes = Array.isArray(story.scenes) ? story.scenes : [];

    const capitoleCreateSet = new Set(scenes.map(sc => Math.max(1, Number(sc.chapter) || 1)));
    const maxCapitolCreat = capitoleCreateSet.size > 0 ? Math.max(...capitoleCreateSet) : 0;
    const isCompletedNovel = maxCapitolCreat >= totalChapters && scenes.length > 0;

    let progres = null;
    try {
        const raw = localStorage.getItem(`storycraft_progress_${story.id}`);
        if (raw) progres = JSON.parse(raw);
    } catch {}

    if (!progres || scenes.length === 0) {
        return {
            percent: 0,
            currentChapter: 1,
            totalChapters,
            isCompletedNovel,
            buttonState: scenes.length === 0 ? "waiting" : "start",
            buttonLabel: scenes.length === 0 ? "⏳ В ожидании" : "▶ Начать"
        };
    }

    const sIdx = Math.min(progres.sceneIdx || 0, scenes.length - 1);
    const stIdx = progres.stepIdx || 0;
    const scenaCurenta = scenes[sIdx];
    const currentChapter = Math.min(totalChapters, Math.max(1, Number(scenaCurenta?.chapter) || 1));

    const sceneInCapitol = scenes.filter(sc => (Number(sc.chapter) || 1) === currentChapter);
    const indexInCapitol = Math.max(0, sceneInCapitol.findIndex(sc => sc.id === scenaCurenta?.id));
    const totalStepsInScena = Math.max(1, scenaCurenta?.steps?.length || 1);

    const fractieScena = stIdx / totalStepsInScena;
    const fractieCapitol = (indexInCapitol + fractieScena) / Math.max(1, sceneInCapitol.length);

    const capitoleCompletate = Math.max(progres.completedChapters || 0, currentChapter - 1);
    const rawPercent = ((capitoleCompletate + (progres.completedChapters >= currentChapter ? 0 : fractieCapitol)) / totalChapters) * 100;
    const percent = Math.min(100, Math.max(0, Math.round(rawPercent)));

    const aInceput = percent > 0 || sIdx > 0 || stIdx > 0 || (progres.completedChapters || 0) > 0;
    const aTerminatTotCeExista = (progres.completedChapters || 0) >= maxCapitolCreat;

    let buttonState = "start";
    let buttonLabel = "▶ Начать";

    if (aTerminatTotCeExista && !isCompletedNovel) {
        buttonState = "waiting";
        buttonLabel = "⏳ В ожидании";
    } else if (progres.finished && isCompletedNovel) {
        buttonState = "finished";
        buttonLabel = "▶ Читать заново";
    } else if (aInceput) {
        buttonState = "continue";
        buttonLabel = "▶ Продолжить";
    }

    return {
        percent,
        currentChapter,
        totalChapters,
        isCompletedNovel,
        buttonState,
        buttonLabel
    };
}

async function incarcaPovestiPublice() {
    try {
        const q = query(collection(db, "stories"), orderBy("createdAt", "desc"));
        const snapshot = await getDocs(q);

        toatePovestile = [];
        snapshot.forEach((doc) => {
            const data = doc.data();
            // Nu afișăm pe pagina principală nuvelele salvate în ciornă
            if (data.status === "draft") {
                return;
            }
            toatePovestile.push({
                id: doc.id,
                ...data,
                genre: traduceGen(data.genre)
            });
        });

        afiseazaContinutPagina();
    } catch (err) {
        console.error(err);
        sectionsFeedContainer.innerHTML = `<p class="error-msg">Не удалось загрузить новеллы: ${err.message}</p>`;
    }
}

function construiesteCardHTML(story, favs) {
    const esteFavorit = favs.includes(story.id);
    const stare = calculeazaStareNuvela(story);

    const bgCoverStyle = story.coverImage
        ? `background-image: url('${story.coverImage}');`
        : `background: linear-gradient(135deg, #2b1055 0%, #6b1d5c 50%, #161622 100%);`;

    return `
    <article class="rc-story-card" style="${bgCoverStyle}">
        <div class="rc-card-overlay"></div>

        <div class="rc-card-top">
            <button type="button" class="rc-heart-btn ${esteFavorit ? "liked" : ""}" data-fav-id="${story.id}" title="Добавить в избранное">
                ${esteFavorit ? "♥" : "♡"}
            </button>

            <div class="rc-progress-pill" title="Прогресс чтения">
                ▷ ${stare.percent}%
            </div>
        </div>

        <div class="rc-card-bottom">
            <div class="rc-card-text-info">
                <span class="rc-chapter-indicator">Глава ${stare.currentChapter}/${stare.totalChapters} • ${story.genre}</span>
                <h3 class="rc-card-title">${story.title}</h3>
                <p class="rc-card-author">от ${story.authorName}</p>
                <p class="rc-card-desc-single-line">${story.description}</p>
            </div>

            <div class="rc-card-actions">
                <button type="button" class="rc-play-btn btn-open-novel-detail" data-story-id="${story.id}">
                    ▶ Читать
                </button>

                <button type="button" class="rc-restart-icon-btn" data-restart-id="${story.id}" title="Параметры перезапуска">
                    ↺
                </button>
            </div>
        </div>
    </article>
    `;
}

function afiseazaContinutPagina() {
    const favs = getFavorites();

    if (toatePovestile.length === 0) {
        sectionsFeedContainer.innerHTML = `<p class="empty-state">Опубликованных новелл пока нет. Станьте первым автором!</p>`;
        return;
    }

    if (areFiltreSauCautareActive()) {
        const termen = searchInput.value.toLowerCase().trim();

        const rezultate = toatePovestile.filter(story => {
            const stare = calculeazaStareNuvela(story);

            const potrivesteText =
                !termen ||
                story.title.toLowerCase().includes(termen) ||
                story.authorName.toLowerCase().includes(termen) ||
                (story.description && story.description.toLowerCase().includes(termen));

            const potrivesteGen =
                activeFilters.genres.size === 0 || activeFilters.genres.has(story.genre);

            const statusCurent = stare.isCompletedNovel ? "finished" : "unfinished";
            const potrivesteStatus =
                activeFilters.statuses.size === 0 || activeFilters.statuses.has(statusCurent);

            const potrivesteLike =
                !activeFilters.onlyLiked || favs.includes(story.id);

            return potrivesteText && potrivesteGen && potrivesteStatus && potrivesteLike;
        });

        const resetBtnHTML = `<button type="button" id="inline-reset-filters" class="btn-clear-filters">✕ Сбросить фильтры</button>`;

        if (rezultate.length === 0) {
            sectionsFeedContainer.innerHTML = `
                <div class="category-section-header">
                    <h2 class="category-section-title">Найденные результаты (0)</h2>
                    ${resetBtnHTML}
                </div>
                <p class="empty-state" style="margin-top: 20px;">Не найдено ни одной новеллы, соответствующей выбранным фильтрам.</p>
            `;
        } else {
            sectionsFeedContainer.innerHTML = `
                <div class="category-section-header">
                    <h2 class="category-section-title">Найденные результаты (${rezultate.length})</h2>
                    ${resetBtnHTML}
                </div>
                <div class="novels-responsive-grid">
                    ${rezultate.map(story => construiesteCardHTML(story, favs)).join("")}
                </div>
            `;
        }

        const inlineReset = document.getElementById("inline-reset-filters");
        if (inlineReset) inlineReset.addEventListener("click", reseteazaToateFiltrele);

        ataseazaEvenimenteCarduri();
        return;
    }

    const sectiuniDisponibile = [
        { id: "ALL", label: "Все новеллы", stories: toatePovestile }
    ];

    const nuveleApreciate = toatePovestile.filter(s => favs.includes(s.id));
    if (nuveleApreciate.length > 0) {
        sectiuniDisponibile.push({
            id: "LIKED",
            label: "Понравившиеся новеллы",
            stories: nuveleApreciate
        });
    }

    const genuriOrdonate = ["Романтика", "Фэнтези", "Мистика / Триллер", "Драма"];
    const genuriExistente = [...new Set(toatePovestile.map(s => s.genre).filter(Boolean))];
    const toateGenurileSortate = [
        ...genuriOrdonate.filter(g => genuriExistente.includes(g)),
        ...genuriExistente.filter(g => !genuriOrdonate.includes(g))
    ];

    toateGenurileSortate.forEach(gen => {
        const povestiGen = toatePovestile.filter(s => s.genre === gen);
        if (povestiGen.length > 0) {
            sectiuniDisponibile.push({
                id: gen,
                label: gen,
                stories: povestiGen
            });
        }
    });

    if (!sectiuniDisponibile.some(sec => sec.id === activeSectionTab)) {
        activeSectionTab = "ALL";
    }

    const sectiuneCurenta = sectiuniDisponibile.find(sec => sec.id === activeSectionTab) || sectiuniDisponibile[0];

    const tabsRowHTML = `
        <div class="sections-tabs-row" role="tablist">
            ${sectiuniDisponibile.map(sec => `
                <button type="button"
                    class="section-tab-heading ${sec.id === activeSectionTab ? "active" : ""}"
                    data-sec-id="${sec.id}">
                    ${sec.label}
                </button>
            `).join("")}
        </div>
    `;

    const gridHTML = `
        <div class="novels-responsive-grid">
            ${sectiuneCurenta.stories.map(story => construiesteCardHTML(story, favs)).join("")}
        </div>
    `;

    sectionsFeedContainer.innerHTML = tabsRowHTML + gridHTML;

    document.querySelectorAll(".section-tab-heading").forEach(tabBtn => {
        tabBtn.addEventListener("click", () => {
            activeSectionTab = tabBtn.dataset.secId;
            afiseazaContinutPagina();
        });
    });

    ataseazaEvenimenteCarduri();
}

function ataseazaEvenimenteCarduri() {
    document.querySelectorAll(".rc-heart-btn[data-fav-id]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleFavorite(btn.dataset.favId);
        });
    });

    document.querySelectorAll(".btn-open-novel-detail").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const story = toatePovestile.find(s => s.id === btn.dataset.storyId);
            if (story) deschideDisplayNuvela(story);
        });
    });

    document.querySelectorAll(".rc-restart-icon-btn[data-restart-id]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const story = toatePovestile.find(s => s.id === btn.dataset.restartId);
            if (story) deschideModalRestart(story);
        });
    });
}

function deschideDisplayNuvela(story) {
    povesteDeschisaInDetail = story;
    const stare = calculeazaStareNuvela(story);

    if (story.coverImage) {
        detailOverlay.style.backgroundImage = `url('${story.coverImage}')`;
    } else {
        detailOverlay.style.background = "linear-gradient(135deg, #2b1055 0%, #6b1d5c 50%, #161622 100%)";
    }

    actualizeazaInimioaraDetail(story.id);
    detailProgressPill.innerText = `▷ ${stare.percent}%`;

    if (stare.isCompletedNovel) {
        detailStatusBadge.innerText = "Завершена";
        detailStatusBadge.className = "novel-status-badge status-finished";
    } else {
        detailStatusBadge.innerText = "Не завершена";
        detailStatusBadge.className = "novel-status-badge status-unfinished";
    }

    detailChapterInfo.innerText = `Глава ${stare.currentChapter}/${stare.totalChapters} • ${story.genre}`;
    detailTitle.innerText = story.title;
    detailAuthor.innerText = `от ${story.authorName}`;
    detailDescription.innerText = story.description || "Без описания.";

    detailActionBtn.innerText = stare.buttonLabel;
    detailActionBtn.classList.remove("btn-waiting-disabled");
    detailActionBtn.disabled = false;

    if (stare.buttonState === "waiting") {
        detailActionBtn.classList.add("btn-waiting-disabled");
        detailActionBtn.disabled = true;
    }

    detailOverlay.style.display = "flex";
    document.body.style.overflow = "hidden";
}

function inchideDisplayNuvela() {
    detailOverlay.style.display = "none";
    povesteDeschisaInDetail = null;
    document.body.style.overflow = "";
}

closeDetailBtn.addEventListener("click", inchideDisplayNuvela);

detailHeartBtn.addEventListener("click", () => {
    if (povesteDeschisaInDetail) {
        toggleFavorite(povesteDeschisaInDetail.id);
    }
});

detailActionBtn.addEventListener("click", () => {
    if (!povesteDeschisaInDetail) return;
    const stare = calculeazaStareNuvela(povesteDeschisaInDetail);

    if (stare.buttonState === "waiting") return;

    if (stare.buttonState === "finished") {
        window.location.href = `player.html?id=${povesteDeschisaInDetail.id}&restart=1`;
    } else {
        window.location.href = `player.html?id=${povesteDeschisaInDetail.id}`;
    }
});

detailRestartBtn.addEventListener("click", () => {
    if (povesteDeschisaInDetail) {
        deschideModalRestart(povesteDeschisaInDetail);
    }
});

function deschideModalRestart(story) {
    const stare = calculeazaStareNuvela(story);
    povesteSelectataPentruRestart = { story, stare };

    restartSubtitleEl.innerText = `«${story.title}» — вы на Главе ${stare.currentChapter} из ${stare.totalChapters}.`;
    btnRestartLastChapter.innerText = `📖 Перепройти только Главу ${stare.currentChapter}`;
    restartModal.style.display = "flex";
}

closeRestartModalBtn.addEventListener("click", () => {
    restartModal.style.display = "none";
});

restartModal.addEventListener("click", (e) => {
    if (e.target === restartModal) restartModal.style.display = "none";
});

btnRestartLastChapter.addEventListener("click", () => {
    if (!povesteSelectataPentruRestart) return;
    const { story, stare } = povesteSelectataPentruRestart;
    window.location.href = `player.html?id=${story.id}&restartChapter=${stare.currentChapter}`;
});

btnRestartWholeStory.addEventListener("click", () => {
    if (!povesteSelectataPentruRestart) return;
    const { story } = povesteSelectataPentruRestart;
    window.location.href = `player.html?id=${story.id}&restart=1`;
});

searchInput.addEventListener("input", afiseazaContinutPagina);

incarcaPovestiPublice();