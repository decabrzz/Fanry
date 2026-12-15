import { db } from "./firebase-config.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const params = new URLSearchParams(window.location.search);
const storyId = params.get("id");
const forceRestart = params.get("restart") === "1";

const screenEl = document.getElementById("reader-screen");
const titleHeaderEl = document.getElementById("player-story-title");
const sceneNameEl = document.getElementById("hud-scene-name");
const charStageEl = document.getElementById("reader-char-stage");
const charImgEl = document.getElementById("reader-char-img");
const choicesContainerEl = document.getElementById("reader-choices");
const dialogBoxEl = document.getElementById("reader-dialog-box");
const speakerEl = document.getElementById("reader-speaker");
const textEl = document.getElementById("reader-text");
const nextHintEl = document.getElementById("reader-next-hint");
const restartBtn = document.getElementById("restart-story-btn");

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
let esteLaFinal = false;

const STORAGE_KEY = `storycraft_progress_${storyId}`;

function hexToRgba(hex, opacityPercent) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacityPercent / 100})`;
}

function aplicaDesignNuvela(design) {
    const d = { ...DEFAULT_DESIGN, ...(design || {}) };
    dialogBoxEl.style.backgroundColor = hexToRgba(d.boxColor, d.opacity);
    textEl.style.color = d.textColor;
    speakerEl.style.backgroundColor = d.badgeColor;

    dialogBoxEl.classList.remove("shape-parchment", "shape-rounded", "shape-pill");
    dialogBoxEl.classList.add(`shape-${d.shape}`);
}

function salveazaProgres() {
    if (!storyId) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
        sceneIdx: currentSceneIdx,
        stepIdx: currentStepIdx,
        finished: esteLaFinal,
        updatedAt: Date.now()
    }));
}

function incarcaProgresSalvat() {
    if (!storyId || forceRestart) {
        localStorage.removeItem(STORAGE_KEY);
        return { sceneIdx: 0, stepIdx: 0, finished: false };
    }
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : { sceneIdx: 0, stepIdx: 0, finished: false };
    } catch {
        return { sceneIdx: 0, stepIdx: 0, finished: false };
    }
}

function normalizeazaPoveste(raw) {
    const characters = Array.isArray(raw.characters) ? raw.characters : [];
    const backgrounds = Array.isArray(raw.backgrounds) ? raw.backgrounds : [];

    const scenes = (raw.scenes || []).map((sc, sIdx) => {
        if (Array.isArray(sc.steps)) return sc;

        const steps = [];
        const esteNarator = !sc.speaker || sc.speaker.toLowerCase() === "narator";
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
                text: "Ce alegi să faci?",
                choices: sc.choices.map(c => ({
                    text: typeof c === "string" ? c : c.text,
                    nextStepId: ""
                }))
            });
        }

        return {
            id: sc.id || `sc_${sIdx}`,
            name: sc.name || `Scena ${sIdx + 1}`,
            backgroundId: sc.backgroundId || "",
            protagonistId: sc.protagonistId || "",
            steps
        };
    });

    return { ...raw, characters, backgrounds, scenes };
}

async function initPlayer() {
    if (!storyId) {
        textEl.innerText = "Lipsește ID-ul poveștii. Întoarce-te în bibliotecă.";
        return;
    }

    try {
        const docSnap = await getDoc(doc(db, "stories", storyId));
        if (!docSnap.exists()) {
            textEl.innerText = "Această poveste nu a fost găsită.";
            return;
        }

        storyData = normalizeazaPoveste(docSnap.data());
        titleHeaderEl.innerText = `${storyData.title} • de ${storyData.authorName}`;
        aplicaDesignNuvela(storyData.design);

        if (!storyData.scenes || storyData.scenes.length === 0) {
            textEl.innerText = "Această poveste nu are încă scene scrise.";
            return;
        }

        const saved = incarcaProgresSalvat();
        if (saved.finished) {
            currentSceneIdx = 0;
            currentStepIdx = 0;
            esteLaFinal = false;
        } else {
            currentSceneIdx = Math.min(saved.sceneIdx || 0, storyData.scenes.length - 1);
            const maxSteps = storyData.scenes[currentSceneIdx]?.steps?.length || 1;
            currentStepIdx = Math.min(saved.stepIdx || 0, maxSteps - 1);
        }

        randeazaPasCurent();
    } catch (err) {
        console.error(err);
        textEl.innerText = "Eroare la încărcarea poveștii: " + err.message;
    }
}

function randeazaPasCurent() {
    const scena = storyData.scenes[currentSceneIdx];
    if (!scena || !scena.steps || scena.steps.length === 0) {
        afiseazaEcranFinal();
        return;
    }

    const pas = scena.steps[currentStepIdx];
    if (!pas) {
        afiseazaEcranFinal();
        return;
    }

    esteLaFinal = false;
    salveazaProgres();

    sceneNameEl.innerText = scena.name || `Scena ${currentSceneIdx + 1}`;

    const bgObj = storyData.backgrounds.find(b => b.id === scena.backgroundId);
    const bgVal = bgObj?.image || "linear-gradient(180deg, #1e1b4b, #311042)";

    if (bgVal.startsWith("http") || bgVal.startsWith("data:")) {
        screenEl.style.background = `url('${bgVal}') center/cover no-repeat`;
    } else {
        screenEl.style.background = bgVal;
    }

    choicesContainerEl.innerHTML = "";
    charImgEl.style.display = "none";
    speakerEl.style.display = "none";
    dialogBoxEl.classList.remove("narrator-mode", "side-left", "side-right", "side-center");
    charStageEl.classList.remove("char-left", "char-right");

    if (pas.type === "narrator") {
        dialogBoxEl.classList.add("narrator-mode", "side-center");
        textEl.innerText = pas.text || "...";
        nextHintEl.style.display = "block";
        nextHintEl.innerText = "Apasă pentru a continua ▾";
    } else if (pas.type === "dialog") {
        const pers = storyData.characters.find(c => c.id === pas.characterId);
        const numeVorbitor = pers ? pers.name : (pas.legacySpeakerName || "Personaj");

        // Verificăm dacă vorbitorul este Protagonistul ales pentru această scenă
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
        nextHintEl.style.display = "block";
        nextHintEl.innerText = "Apasă pentru a continua ▾";
    } else if (pas.type === "choice") {
        dialogBoxEl.classList.add("narrator-mode", "side-center");
        textEl.innerText = pas.text || "Alege ce faci mai departe:";
        nextHintEl.style.display = "none";

        (pas.choices || []).forEach(varianta => {
            const btn = document.createElement("button");
            btn.className = "btn-alegere";
            btn.innerText = varianta.text;
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                navigheazaCatre(varianta.nextStepId);
            });
            choicesContainerEl.appendChild(btn);
        });
    }
}

function navigheazaCatre(targetStepId) {
    if (targetStepId === "END") {
        afiseazaEcranFinal();
        return;
    }

    if (targetStepId) {
        for (let sIdx = 0; sIdx < storyData.scenes.length; sIdx++) {
            const steps = storyData.scenes[sIdx].steps || [];
            const pIdx = steps.findIndex(st => st.id === targetStepId);
            if (pIdx !== -1) {
                currentSceneIdx = sIdx;
                currentStepIdx = pIdx;
                randeazaPasCurent();
                return;
            }
        }
    }

    const scenaCurenta = storyData.scenes[currentSceneIdx];
    if (currentStepIdx + 1 < scenaCurenta.steps.length) {
        currentStepIdx++;
        randeazaPasCurent();
    } else if (currentSceneIdx + 1 < storyData.scenes.length) {
        currentSceneIdx++;
        currentStepIdx = 0;
        randeazaPasCurent();
    } else {
        afiseazaEcranFinal();
    }
}

function afiseazaEcranFinal() {
    esteLaFinal = true;
    salveazaProgres();

    charImgEl.style.display = "none";
    speakerEl.style.display = "none";
    choicesContainerEl.innerHTML = "";
    dialogBoxEl.classList.remove("side-left", "side-right");
    dialogBoxEl.classList.add("narrator-mode", "side-center");
    textEl.innerText = "✨ Ai ajuns la finalul acestei nuvele! Poți reveni în bibliotecă sau poți relua povestea pentru a explora alte alegeri.";
    nextHintEl.style.display = "block";
    nextHintEl.innerText = "Apasă pentru a te întoarce în Bibliotecă";

    const btnReplay = document.createElement("button");
    btnReplay.className = "btn-alegere";
    btnReplay.innerText = "↺ Joacă din nou (alte alegeri)";
    btnReplay.addEventListener("click", (e) => {
        e.stopPropagation();
        reiaDeLaInceput();
    });
    choicesContainerEl.appendChild(btnReplay);
}

function reiaDeLaInceput() {
    localStorage.removeItem(STORAGE_KEY);
    currentSceneIdx = 0;
    currentStepIdx = 0;
    esteLaFinal = false;
    randeazaPasCurent();
}

dialogBoxEl.addEventListener("click", () => {
    if (!storyData) return;

    if (esteLaFinal) {
        window.location.href = "index.html";
        return;
    }

    const pas = storyData.scenes[currentSceneIdx]?.steps[currentStepIdx];
    if (!pas || pas.type === "choice") return;

    navigheazaCatre(pas.nextStepId);
});

restartBtn.addEventListener("click", () => {
    if (confirm("Vrei să resetezi progresul și să începi povestea de la prima scenă?")) {
        reiaDeLaInceput();
    }
});

initPlayer();