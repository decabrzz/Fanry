import { db, auth } from "./firebase-config.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

const params = new URLSearchParams(window.location.search);
const storyId = params.get("id");
const previewMode = params.get("preview"); // "editor" | "draft" | null
const previewChapterParam = parseInt(params.get("chapter")) || 0;
const forceRestart = params.get("restart") === "1";
const restartChapterParam = parseInt(params.get("restartChapter")) || 0;
const isPreview = previewMode === "editor" || previewMode === "draft";

const splashLoaderEl = document.getElementById("fanry-splash-loader");

const screenEl = document.getElementById("reader-screen");
const topTapZone = document.getElementById("top-tap-zone");
const topBarEl = document.getElementById("reader-top-bar");
const openHamburgerBtn = document.getElementById("open-hamburger-btn");
const closeHamburgerBtn = document.getElementById("close-hamburger-btn");
const infoDrawerEl = document.getElementById("novel-info-drawer");

const infoGenreEl = document.getElementById("info-genre");
const infoTitleEl = document.getElementById("info-title");
const infoAuthorEl = document.getElementById("info-author");
const infoDescEl = document.getElementById("info-description");
const infoProgressEl = document.getElementById("info-progress");
const infoTotalScenesEl = document.getElementById("info-total-scenes");
const drawerContinueBtn = document.getElementById("drawer-continue-btn");
const drawerRestartBtn = document.getElementById("drawer-restart-btn");

const charStageEl = document.getElementById("reader-char-stage");
const charImgEl = document.getElementById("reader-char-img");
const dialogBoxEl = document.getElementById("reader-dialog-box");
const speakerEl = document.getElementById("reader-speaker");
const textEl = document.getElementById("reader-text");

const choiceStageWrapper = document.getElementById("choice-stage-wrapper");
const choiceQuestionBox = document.getElementById("choice-question-box");
const choiceQuestionText = document.getElementById("choice-question-text");
const choicesContainerEl = document.getElementById("reader-choices");

const chapterEndScreen = document.getElementById("chapter-end-screen");
const endGenreBadge = document.getElementById("end-genre-badge");
const endNovelTitle = document.getElementById("end-novel-title");
const endNovelAuthor = document.getElementById("end-novel-author");
const endChaptersCount = document.getElementById("end-chapters-count");
const btnNextChapter = document.getElementById("btn-next-chapter");

const DEFAULT_DESIGN = {
    shape: "parchment",
    boxColor: "#d6d6dc",
    textColor: "#181820",
    badgeColor: "#1e222d",
    opacity: 95
};

let storyData = null;
let currentSceneIdx = 0;
let currentStepIdx = 0;
let esteLaFinalDeCapitol = false;
let nextChapterSceneIdx = -1;
let hideTopBarTimer = null;
let hideSplashTimer = null;

const STORAGE_KEY = `storycraft_progress_${storyId}`;

// Funcții pentru ecranul de încărcare (poza Fanry + cerculețul rotativ, fără text)
function arataEcranIncarcare() {
    clearTimeout(hideSplashTimer);
    if (splashLoaderEl) {
        splashLoaderEl.classList.remove("hidden");
    }
}

function ascundeEcranIncarcare(delayMs = 1800) {
    clearTimeout(hideSplashTimer);
    if (!splashLoaderEl) return;
    hideSplashTimer = setTimeout(() => {
        splashLoaderEl.classList.add("hidden");
    }, delayMs);
}

function traduceGen(genRaw) {
    const map = {
        "Romantism": "Романтика",
        "Fantasy": "Фэнтези",
        "Mister / Thriller": "Мистика / Триллер",
        "Dramă": "Драма"
    };
    return map[genRaw] || genRaw || "Новелла";
}

function arataBaraSus() {
    if (!topBarEl) return;
    topBarEl.classList.add("visible");
    clearTimeout(hideTopBarTimer);
    hideTopBarTimer = setTimeout(() => {
        if (infoDrawerEl && !infoDrawerEl.classList.contains("open")) {
            topBarEl.classList.remove("visible");
        }
    }, 4000);
}

if (topTapZone) {
    topTapZone.addEventListener("click", (e) => {
        e.stopPropagation();
        if (topBarEl.classList.contains("visible")) {
            topBarEl.classList.remove("visible");
        } else {
            arataBaraSus();
        }
    });
}

if (openHamburgerBtn) {
    openHamburgerBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        actualizeazaDateDrawer();
        infoDrawerEl.classList.add("open");
    });
}

if (closeHamburgerBtn) {
    closeHamburgerBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        infoDrawerEl.classList.remove("open");
        topBarEl.classList.remove("visible");
    });
}

if (drawerContinueBtn) {
    drawerContinueBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        infoDrawerEl.classList.remove("open");
        topBarEl.classList.remove("visible");
    });
}

if (drawerRestartBtn) {
    drawerRestartBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (confirm("Сбросить прогресс и начать историю с самого начала?")) {
            infoDrawerEl.classList.remove("open");
            topBarEl.classList.remove("visible");
            reiaDeLaInceput();
        }
    });
}

function actualizeazaDateDrawer() {
    if (!storyData) return;
    const scenaCurenta = storyData.scenes?.[currentSceneIdx];
    const capCurent = scenaCurenta?.chapter || 1;
    const totalCap = storyData.totalChapters || 1;

    if (infoGenreEl) infoGenreEl.innerText = traduceGen(storyData.genre);
    if (infoTitleEl) infoTitleEl.innerText = storyData.title || "Без названия";
    if (infoAuthorEl) infoAuthorEl.innerText = `от ${storyData.authorName || "Неизвестного автора"}`;
    if (infoDescEl) infoDescEl.innerText = storyData.description || "Без описания.";
    if (infoProgressEl) infoProgressEl.innerText = `Гл. ${capCurent}/${totalCap} • Сцена ${currentSceneIdx + 1}`;
    if (infoTotalScenesEl) infoTotalScenesEl.innerText = storyData.scenes?.length || 0;
}

function hexToRgba(hex, opacityPercent) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacityPercent / 100})`;
}

// Reținem designul curent ca să îl aplicăm și pe fiecare buton de alegere
let currentNovelDesign = { ...DEFAULT_DESIGN };

function aplicaDesignNuvela(design) {
    const d = { ...DEFAULT_DESIGN, ...(design || {}) };
    currentNovelDesign = d;
    const bgRgba = hexToRgba(d.boxColor, d.opacity);

    dialogBoxEl.style.backgroundColor = bgRgba;
    textEl.style.color = d.textColor;
    speakerEl.style.backgroundColor = d.badgeColor;

    // Întrebarea NU are fundal, doar textul curat
    choiceQuestionBox.style.backgroundColor = "transparent";
    choiceQuestionBox.style.border = "none";
    choiceQuestionBox.style.boxShadow = "none";

    dialogBoxEl.classList.remove("shape-parchment", "shape-rounded", "shape-pill");
    dialogBoxEl.classList.add(`shape-${d.shape}`);
}

function salveazaProgres(capitolFinalizat = 0) {
    if (!storyId || isPreview) return;
    const totalCap = Math.max(1, Number(storyData?.totalChapters) || 1);
    const esteTotulTerminat = capitolFinalizat >= totalCap && nextChapterSceneIdx === -1;

    localStorage.setItem(STORAGE_KEY, JSON.stringify({
        sceneIdx: currentSceneIdx,
        stepIdx: currentStepIdx,
        completedChapters: capitolFinalizat,
        finished: esteTotulTerminat,
        updatedAt: Date.now()
    }));
}

function incarcaProgresSalvat() {
    if (!storyId || forceRestart || isPreview) {
        if (!isPreview && storyId) localStorage.removeItem(STORAGE_KEY);
        return { sceneIdx: 0, stepIdx: 0, completedChapters: 0, finished: false };
    }
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : { sceneIdx: 0, stepIdx: 0, completedChapters: 0, finished: false };
    } catch {
        return { sceneIdx: 0, stepIdx: 0, completedChapters: 0, finished: false };
    }
}

function normalizeazaPoveste(raw) {
    const characters = Array.isArray(raw.characters) ? raw.characters : [];
    const backgrounds = Array.isArray(raw.backgrounds) ? raw.backgrounds : [];

    const scenes = (raw.scenes || []).map((sc, sIdx) => {
        if (Array.isArray(sc.steps)) return sc;

        const steps = [];
        const esteNarator = !sc.speaker || sc.speaker.toLowerCase() === "narator" || sc.speaker.toLowerCase() === "автор";
        steps.push({
            id: `legacy_${sIdx}_1`,
            type: esteNarator ? "narrator" : "dialog",
            legacySpeakerName: sc.speaker || "",
            characterId: "",
            text: sc.text || "",
            nextStepId: "",
            choices: []
        });

        if (Array.isArray(sc.choices) && sc.choices.length > 0) {
            steps.push({
                id: `legacy_${sIdx}_2`,
                type: "choice",
                text: "Что ты выберешь?",
                choices: sc.choices.map(c => ({
                    text: typeof c === "string" ? c : c.text,
                    nextStepId: ""
                }))
            });
        }

        return {
            id: sc.id || `sc_${sIdx}`,
            chapter: sc.chapter || 1,
            name: sc.name || `Сцена ${sIdx + 1}`,
            backgroundId: sc.backgroundId || "",
            protagonistId: sc.protagonistId || "",
            steps
        };
    });

    return { ...raw, characters, backgrounds, scenes };
}

async function initPlayer() {
    arataEcranIncarcare();

    // 1. PREVIZUALIZARE LIVE DIN EDITOR
    if (previewMode === "editor") {
        try {
            const rawPreview = localStorage.getItem("fanry_live_preview");
            if (!rawPreview) {
                textEl.innerText = "Нет данных для предпросмотра. Нажмите «👁 Предпросмотр главы» в редакторе.";
                arataBaraSus();
                ascundeEcranIncarcare(300);
                return;
            }
            storyData = normalizeazaPoveste(JSON.parse(rawPreview));
            aplicaDesignNuvela(storyData.design);
            actualizeazaDateDrawer();

            if (!storyData.scenes || storyData.scenes.length === 0) {
                textEl.innerText = "В этом предпросмотре пока нет сцен.";
                arataBaraSus();
                ascundeEcranIncarcare(300);
                return;
            }

            currentSceneIdx = 0;
            currentStepIdx = 0;
            esteLaFinalDeCapitol = false;
            randeazaPasCurent();
            ascundeEcranIncarcare(600);
            return;
        } catch (err) {
            console.error(err);
            textEl.innerText = "Ошибка загрузки предпросмотра: " + err.message;
            arataBaraSus();
            ascundeEcranIncarcare(300);
            return;
        }
    }

    // 2. CITIRE CIORNĂ DIN PROFILUL UTILIZATORULUI
    if (previewMode === "draft" && storyId) {
        try {
            let activeUser = auth.currentUser;
            if (!activeUser) {
                await new Promise((resolve) => {
                    const unsub = onAuthStateChanged(auth, (u) => {
                        activeUser = u;
                        unsub();
                        resolve();
                    });
                });
            }

            if (!activeUser) {
                textEl.innerText = "Войдите в аккаунт, чтобы читать свои черновики.";
                arataBaraSus();
                ascundeEcranIncarcare(300);
                return;
            }

            const allDrafts = JSON.parse(localStorage.getItem(`fanry_drafts_${activeUser.uid}`) || "{}");
            const draftEntry = allDrafts[storyId];

            if (!draftEntry || !Array.isArray(draftEntry.draftScenes) || draftEntry.draftScenes.length === 0) {
                textEl.innerText = "Черновик не найден или пуст.";
                arataBaraSus();
                ascundeEcranIncarcare(300);
                return;
            }

            let scenesToPlay = draftEntry.draftScenes;
            if (previewChapterParam > 0) {
                const filtered = scenesToPlay.filter(sc => (Number(sc.chapter) || 1) === previewChapterParam);
                if (filtered.length > 0) scenesToPlay = filtered;
            }

            storyData = normalizeazaPoveste({
                ...draftEntry,
                scenes: scenesToPlay
            });
            aplicaDesignNuvela(storyData.design);
            actualizeazaDateDrawer();

            currentSceneIdx = 0;
            currentStepIdx = 0;
            esteLaFinalDeCapitol = false;
            randeazaPasCurent();
            ascundeEcranIncarcare(600);
            return;
        } catch (err) {
            console.error(err);
            textEl.innerText = "Ошибка загрузки черновика: " + err.message;
            arataBaraSus();
            ascundeEcranIncarcare(300);
            return;
        }
    }

    // 3. MOD NORMAL (nuvelă publicată)
    if (!storyId) {
        textEl.innerText = "Отсутствует ID истории. Нажмите вверху, чтобы вернуться в библиотеку.";
        arataBaraSus();
        ascundeEcranIncarcare(300);
        return;
    }

    try {
        const docSnap = await getDoc(doc(db, "stories", storyId));
        if (!docSnap.exists()) {
            textEl.innerText = "Эта история не найдена.";
            arataBaraSus();
            ascundeEcranIncarcare(300);
            return;
        }

        storyData = normalizeazaPoveste(docSnap.data());
        aplicaDesignNuvela(storyData.design);
        actualizeazaDateDrawer();

        if (!storyData.scenes || storyData.scenes.length === 0) {
            textEl.innerText = "В этой истории пока нет написанных сцен.";
            arataBaraSus();
            ascundeEcranIncarcare(300);
            return;
        }

        if (restartChapterParam > 0) {
            const idxScenaCapitol = storyData.scenes.findIndex(sc => (Number(sc.chapter) || 1) === restartChapterParam);
            currentSceneIdx = idxScenaCapitol !== -1 ? idxScenaCapitol : 0;
            currentStepIdx = 0;
            esteLaFinalDeCapitol = false;
            salveazaProgres(Math.max(0, restartChapterParam - 1));
        } else {
            const saved = incarcaProgresSalvat();
            if (saved.finished) {
                currentSceneIdx = 0;
                currentStepIdx = 0;
                esteLaFinalDeCapitol = false;
            } else {
                currentSceneIdx = Math.min(saved.sceneIdx || 0, storyData.scenes.length - 1);
                const maxSteps = storyData.scenes[currentSceneIdx]?.steps?.length || 1;
                currentStepIdx = Math.min(saved.stepIdx || 0, maxSteps - 1);
            }
        }

        randeazaPasCurent();
        ascundeEcranIncarcare(1800);
    } catch (err) {
        console.error(err);
        textEl.innerText = "Ошибка загрузки истории: " + err.message;
        arataBaraSus();
        ascundeEcranIncarcare(300);
    }
}

function randeazaPasCurent() {
    if (!storyData || !storyData.scenes) return;

    const scena = storyData.scenes[currentSceneIdx];
    if (!scena || !scena.steps || scena.steps.length === 0) {
        afiseazaEcranFinalCapitol();
        return;
    }

    const pas = scena.steps[currentStepIdx];
    if (!pas) {
        afiseazaEcranFinalCapitol();
        return;
    }

    esteLaFinalDeCapitol = false;
    chapterEndScreen.style.display = "none";

    const capCurent = Number(scena.chapter) || 1;
    salveazaProgres(Math.max(0, capCurent - 1));

    const bgObj = storyData.backgrounds.find(b => b.id === scena.backgroundId);
    const bgVal = bgObj?.image || "linear-gradient(180deg, #1e1b4b, #311042)";

    if (bgVal.startsWith("http") || bgVal.startsWith("data:")) {
        screenEl.style.background = `url('${bgVal}') center/cover no-repeat`;
    } else {
        screenEl.style.background = bgVal;
    }

    choicesContainerEl.innerHTML = "";
    choiceStageWrapper.style.display = "none";
    dialogBoxEl.style.display = "none";
    charImgEl.style.display = "none";
    speakerEl.style.display = "none";

    dialogBoxEl.classList.remove("narrator-center-mode", "side-left", "side-right", "side-center");
    charStageEl.classList.remove("char-left", "char-right");

    if (pas.type === "narrator") {
        dialogBoxEl.style.display = "block";
        dialogBoxEl.classList.add("narrator-center-mode");
        textEl.innerText = pas.text || "...";
    } else if (pas.type === "dialog") {
        dialogBoxEl.style.display = "block";
        const pers = storyData.characters.find(c => c.id === pas.characterId);
        const numeVorbitor = pers ? pers.name : (pas.legacySpeakerName || "Персонаж");
        const esteProtagonist = scena.protagonistId && pas.characterId === scena.protagonistId;

        if (esteProtagonist) {
            dialogBoxEl.classList.add("side-left");
            charStageEl.classList.add("char-left");
        } else {
            dialogBoxEl.classList.add("side-right");
            charStageEl.classList.add("char-right");
        }

        speakerEl.innerText = numeVorbitor;
        speakerEl.style.display = "block";

        if (pers && pers.image) {
            charImgEl.src = pers.image;
            charImgEl.style.display = "block";
        }

        textEl.innerText = pas.text || "...";
    } else if (pas.type === "choice") {
        choiceStageWrapper.style.display = "flex";
        choiceQuestionText.innerText = pas.text || "Выбери действие:";

        const d = currentNovelDesign;
        const btnBgRgba = hexToRgba(d.boxColor, d.opacity);

        (pas.choices || []).forEach(varianta => {
            const btn = document.createElement("button");
            btn.className = `btn-alegere shape-${d.shape}`;
            btn.innerText = varianta.text;

            // Aplicăm stilul ales de creator și pe variantele de răspuns
            btn.style.backgroundColor = btnBgRgba;
            btn.style.color = d.textColor;

            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                navigheazaCatre(varianta.nextStepId);
            });
            choicesContainerEl.appendChild(btn);
        });
    }
}

function navigheazaCatre(targetStepId) {
    if (!storyData || !storyData.scenes) return;

    const scenaCurenta = storyData.scenes[currentSceneIdx];
    const capitolCurent = Number(scenaCurenta?.chapter) || 1;

    if (targetStepId === "END") {
        afiseazaEcranFinalCapitol();
        return;
    }

    if (targetStepId) {
        for (let sIdx = 0; sIdx < storyData.scenes.length; sIdx++) {
            const steps = storyData.scenes[sIdx].steps || [];
            const pIdx = steps.findIndex(st => st.id === targetStepId);
            if (pIdx !== -1) {
                const capitolDestinatie = Number(storyData.scenes[sIdx].chapter) || 1;
                currentSceneIdx = sIdx;
                currentStepIdx = pIdx;

                if (capitolDestinatie > capitolCurent) {
                    afiseazaEcranFinalCapitol(capitolCurent, sIdx);
                } else {
                    randeazaPasCurent();
                }
                return;
            }
        }
    }

    if (currentStepIdx + 1 < scenaCurenta.steps.length) {
        currentStepIdx++;
        randeazaPasCurent();
    } else if (currentSceneIdx + 1 < storyData.scenes.length) {
        const urmatoareaScena = storyData.scenes[currentSceneIdx + 1];
        const capitolUrmator = Number(urmatoareaScena.chapter) || 1;

        if (capitolUrmator > capitolCurent) {
            afiseazaEcranFinalCapitol(capitolCurent, currentSceneIdx + 1);
        } else {
            currentSceneIdx++;
            currentStepIdx = 0;
            randeazaPasCurent();
        }
    } else {
        afiseazaEcranFinalCapitol(capitolCurent, -1);
    }
}

function afiseazaEcranFinalCapitol(capitolTerminat = null, idxScenaUrmatorCapitol = null) {
    esteLaFinalDeCapitol = true;

    const scenaCurenta = storyData.scenes[currentSceneIdx];
    const capTrecut = capitolTerminat || (Number(scenaCurenta?.chapter) || 1);
    const totalCap = Math.max(1, Number(storyData.totalChapters) || 1);

    if (idxScenaUrmatorCapitol !== null) {
        nextChapterSceneIdx = idxScenaUrmatorCapitol;
    } else {
        nextChapterSceneIdx = storyData.scenes.findIndex((sc, idx) => idx > currentSceneIdx && (Number(sc.chapter) || 1) > capTrecut);
    }

    if (nextChapterSceneIdx !== -1) {
        currentSceneIdx = nextChapterSceneIdx;
        currentStepIdx = 0;
        salveazaProgres(capTrecut);
    } else {
        salveazaProgres(capTrecut);
    }

    charImgEl.style.display = "none";
    speakerEl.style.display = "none";
    dialogBoxEl.style.display = "none";
    choiceStageWrapper.style.display = "none";

    if (storyData.coverImage) {
        chapterEndScreen.style.backgroundImage = `url('${storyData.coverImage}')`;
    } else {
        chapterEndScreen.style.background = "linear-gradient(135deg, #2b1055 0%, #6b1d5c 50%, #161622 100%)";
    }

    endGenreBadge.innerText = traduceGen(storyData.genre);
    endNovelTitle.innerText = storyData.title || "Без названия";
    endNovelAuthor.innerText = `от ${storyData.authorName || "Автора"}`;
    endChaptersCount.innerText = `${Math.min(capTrecut, totalCap)} / ${totalCap} глав`;

    // Căutăm butonul de Главная страница și textul ajutător de preview
    const homeBtn = chapterEndScreen.querySelector("a[href='index.html'], a[href='./index.html'], .btn-home, .end-home-btn");
    let previewHintEl = document.getElementById("preview-end-hint");

    if (previewMode === "editor") {
        // Ascundem butonul "Главная страница"
        if (homeBtn) homeBtn.style.display = "none";

        // Transformăm butonul principal în "Повторить предпросмотр"
        btnNextChapter.style.display = "block";
        btnNextChapter.innerText = "🔄 Повторить предпросмотр";
        btnNextChapter.disabled = false;
        btnNextChapter.onclick = (e) => {
            e.stopPropagation();
            currentSceneIdx = 0;
            currentStepIdx = 0;
            esteLaFinalDeCapitol = false;
            randeazaPasCurent();
        };

        // Adăugăm textul de întoarcere în editor dacă nu există deja
        if (!previewHintEl) {
            previewHintEl = document.createElement("p");
            previewHintEl.id = "preview-end-hint";
            previewHintEl.style.cssText = "color: #9ca3af; font-size: 0.9rem; margin-top: 12px; text-align: center;";
            btnNextChapter.insertAdjacentElement("afterend", previewHintEl);
        }
        previewHintEl.innerText = "Вернитесь в редактор, чтобы применить изменения.";
        previewHintEl.style.display = "block";
    } else {
        // Comportament normal (citire din Home sau din Profil)
        if (homeBtn) homeBtn.style.display = "";
        if (previewHintEl) previewHintEl.style.display = "none";
        btnNextChapter.onclick = null;

        if (nextChapterSceneIdx !== -1) {
            btnNextChapter.style.display = "block";
            const nrCapUrmator = Number(storyData.scenes[nextChapterSceneIdx].chapter) || (capTrecut + 1);
            const titluCapUrmator = storyData.chapterTitles?.[nrCapUrmator] || `Глава ${nrCapUrmator}`;
            btnNextChapter.innerText = `▶ Следующая глава (${titluCapUrmator})`;
            btnNextChapter.disabled = false;
        } else {
            btnNextChapter.style.display = "none";
        }
    }

    chapterEndScreen.style.display = "flex";
}

if (btnNextChapter) {
    btnNextChapter.addEventListener("click", (e) => {
        e.stopPropagation();
        if (nextChapterSceneIdx !== -1) {
            arataEcranIncarcare();
            currentSceneIdx = nextChapterSceneIdx;
            currentStepIdx = 0;
            esteLaFinalDeCapitol = false;
            randeazaPasCurent();
            ascundeEcranIncarcare(1500);
        }
    });
}

function reiaDeLaInceput() {
    arataEcranIncarcare();
    if (!isPreview && storyId) localStorage.removeItem(STORAGE_KEY);
    currentSceneIdx = 0;
    currentStepIdx = 0;
    esteLaFinalDeCapitol = false;
    randeazaPasCurent();
    ascundeEcranIncarcare(1500);
}

if (screenEl) {
    screenEl.addEventListener("click", (e) => {
        if (!storyData || !storyData.scenes) return;

        if (infoDrawerEl && infoDrawerEl.classList.contains("open")) return;
        if (esteLaFinalDeCapitol) return;
        if (e.target.closest("#top-tap-zone") || e.target.closest("#reader-top-bar")) return;

        const pas = storyData.scenes[currentSceneIdx]?.steps?.[currentStepIdx];
        if (!pas || pas.type === "choice") return;

        navigheazaCatre(pas.nextStepId);
    });
}

initPlayer();