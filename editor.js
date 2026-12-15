import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { collection, addDoc, doc, getDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const params = new URLSearchParams(window.location.search);
const editStoryId = params.get("id");
const isDraftMode = params.get("draft") === "1";
const isNewChapterMode = params.get("newChapter") === "1";
const focusChapterParam = parseInt(params.get("chapter")) || 0;

let currentUser = null;
let sceneCounter = 0;

let coverImageData = "";
let characters = [];
let backgrounds = [];
let scenes = [];
let chapterTitles = {}; // Ex: { 1: "Глава 1", 2: "Глава 2" }

let design = {
    shape: "parchment",
    boxColor: "#d6d6dc",
    textColor: "#181820",
    badgeColor: "#1e222d",
    opacity: 95
};

// Elemente secțiuni colapsabile și mini-dashboard setări
const toggleNovelSettingsBtn = document.getElementById("toggle-novel-settings-btn");
const closeNovelSettingsBtn = document.getElementById("close-novel-settings-btn");
const novelSettingsDashboard = document.getElementById("novel-settings-dashboard");

const secBasicInfo = document.getElementById("sec-basic-info");
const secCharacters = document.getElementById("sec-characters");
const secBackgrounds = document.getElementById("sec-backgrounds");
const secDialogDesign = document.getElementById("sec-dialog-design");

// Ascunde cele 4 secțiuni de configurare (folosit când se adaugă/editează un capitol)
function ascundeSectiunileDeConfigurare() {
    if (secBasicInfo) secBasicInfo.style.display = "none";
    if (secCharacters) secCharacters.style.display = "none";
    if (secBackgrounds) secBackgrounds.style.display = "none";
    if (secDialogDesign) secDialogDesign.style.display = "none";
    document.querySelectorAll(".settings-mini-tab-btn").forEach(b => b.classList.remove("active"));
}

if (toggleNovelSettingsBtn && novelSettingsDashboard) {
    toggleNovelSettingsBtn.addEventListener("click", () => {
        const isClosed = novelSettingsDashboard.style.display === "none";
        novelSettingsDashboard.style.display = isClosed ? "block" : "none";
        toggleNovelSettingsBtn.classList.toggle("active", isClosed);
    });
}

if (closeNovelSettingsBtn && novelSettingsDashboard) {
    closeNovelSettingsBtn.addEventListener("click", () => {
        novelSettingsDashboard.style.display = "none";
        if (toggleNovelSettingsBtn) toggleNovelSettingsBtn.classList.remove("active");
    });
}

// Butoanele din mini-dashboard-ul de setări deschid secțiunea aleasă de creator
document.querySelectorAll(".settings-mini-tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        const targetId = btn.dataset.targetSec;
        const targetEl = document.getElementById(targetId);
        if (!targetEl) return;

        const isHidden = targetEl.style.display === "none";
        targetEl.style.display = isHidden ? "block" : "none";
        btn.classList.toggle("active", isHidden);
    });
});

document.querySelectorAll(".close-subsec-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        const targetId = btn.dataset.closeSec;
        const targetEl = document.getElementById(targetId);
        if (targetEl) targetEl.style.display = "none";
        const tabBtn = document.querySelector(`.settings-mini-tab-btn[data-target-sec="${targetId}"]`);
        if (tabBtn) tabBtn.classList.remove("active");
    });
});

function traduceGen(genRaw) {
    const map = {
        "Romantism": "Романтика",
        "Fantasy": "Фэнтези",
        "Mister / Thriller": "Мистика / Триллер",
        "Dramă": "Драма"
    };
    return map[genRaw] || genRaw || "Романтика";
}

function proceseazaImagineLocal(file, maxWidth = 720, pastreazaTransparenta = false) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement("canvas");
                let w = img.width;
                let h = img.height;
                if (w > maxWidth) {
                    h = Math.round((h * maxWidth) / w);
                    w = maxWidth;
                }
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, w, h);

                if (pastreazaTransparenta) {
                    resolve(canvas.toDataURL("image/png"));
                } else {
                    resolve(canvas.toDataURL("image/jpeg", 0.8));
                }
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function hexToRgba(hex, opacityPercent) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacityPercent / 100})`;
}

const coverUrlInput = document.getElementById("story-cover-url");
const coverFileInput = document.getElementById("story-cover-file");
const coverPreviewBox = document.getElementById("cover-preview-box");
const coverPreviewImg = document.getElementById("cover-preview-img");

function actualizeazaPreviewCoperta(src) {
    coverImageData = src || "";
    if (coverImageData) {
        coverPreviewImg.src = coverImageData;
        coverPreviewBox.style.display = "flex";
    } else {
        coverPreviewBox.style.display = "none";
    }
}

coverUrlInput.addEventListener("input", (e) => actualizeazaPreviewCoperta(e.target.value.trim()));
coverFileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const dataUrl = await proceseazaImagineLocal(file, 720, false);
    coverUrlInput.value = "";
    actualizeazaPreviewCoperta(dataUrl);
});

const boxColorInput = document.getElementById("design-box-color");
const textColorInput = document.getElementById("design-text-color");
const badgeColorInput = document.getElementById("design-badge-color");
const opacityInput = document.getElementById("design-opacity");
const opacityVal = document.getElementById("opacity-val");
const livePreview = document.getElementById("live-dialog-preview");
const liveSpeaker = document.getElementById("live-speaker-preview");
const liveText = document.getElementById("live-text-preview");

function actualizeazaPreviewDesign() {
    design.boxColor = boxColorInput.value;
    design.textColor = textColorInput.value;
    design.badgeColor = badgeColorInput.value;
    design.opacity = parseInt(opacityInput.value);

    opacityVal.innerText = `${design.opacity}%`;
    livePreview.style.backgroundColor = hexToRgba(design.boxColor, design.opacity);
    liveText.style.color = design.textColor;
    liveSpeaker.style.backgroundColor = design.badgeColor;

    livePreview.classList.remove("shape-parchment", "shape-rounded", "shape-pill");
    livePreview.classList.add(`shape-${design.shape}`);
}

document.querySelectorAll(".shape-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".shape-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        design.shape = btn.dataset.shape;
        actualizeazaPreviewDesign();
    });
});

[boxColorInput, textColorInput, badgeColorInput, opacityInput].forEach(el => {
    el.addEventListener("input", actualizeazaPreviewDesign);
});

const charsContainer = document.getElementById("characters-container");
const bgsContainer = document.getElementById("backgrounds-container");

function randeazaListaPersonaje() {
    charsContainer.innerHTML = characters.map((c, idx) => `
        <div class="asset-item-card">
            <img src="${c.image || 'https://placehold.co/60x60/252538/ff4d8d?text=П'}" class="asset-thumb" alt="Персонаж">
            <div class="asset-fields">
                <input type="text" class="char-name-inp" data-idx="${idx}" value="${c.name}" placeholder="Имя персонажа">
                <div class="asset-upload-row">
                    <input type="text" class="char-url-inp" data-idx="${idx}" value="${c.image.startsWith('data:') ? '' : c.image}" placeholder="Ссылка на PNG или файл">
                    <label class="btn-upload-mini">
                        📁 PNG
                        <input type="file" accept="image/*" class="char-file-inp" data-idx="${idx}" hidden>
                    </label>
                </div>
            </div>
            <button type="button" class="btn-del-asset del-char-btn" data-idx="${idx}" title="Удалить">✕</button>
        </div>
    `).join("") || `<p class="empty-state">Персонажи ещё не добавлены.</p>`;

    charsContainer.querySelectorAll(".char-name-inp").forEach(inp => {
        inp.addEventListener("input", (e) => {
            characters[e.target.dataset.idx].name = e.target.value;
            randeazaToateScenele();
        });
    });

    charsContainer.querySelectorAll(".char-url-inp").forEach(inp => {
        inp.addEventListener("input", (e) => {
            characters[e.target.dataset.idx].image = e.target.value.trim();
            randeazaListaPersonaje();
        });
    });

    charsContainer.querySelectorAll(".char-file-inp").forEach(inp => {
        inp.addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const idx = e.target.dataset.idx;
            characters[idx].image = await proceseazaImagineLocal(file, 450, true);
            randeazaListaPersonaje();
        });
    });

    charsContainer.querySelectorAll(".del-char-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            characters.splice(btn.dataset.idx, 1);
            randeazaListaPersonaje();
            randeazaToateScenele();
        });
    });
}

function randeazaListaFundaluri() {
    bgsContainer.innerHTML = backgrounds.map((b, idx) => `
        <div class="asset-item-card">
            <div class="asset-thumb" style="${b.image.startsWith('linear') ? `background:${b.image}` : `background-image:url('${b.image}');background-size:cover;background-position:center;`}"></div>
            <div class="asset-fields">
                <input type="text" class="bg-name-inp" data-idx="${idx}" value="${b.name}" placeholder="Название фона (например: Лес ночью)">
                <div class="asset-upload-row">
                    <input type="text" class="bg-url-inp" data-idx="${idx}" value="${b.image.startsWith('data:') ? '' : b.image}" placeholder="URL или градиент">
                    <label class="btn-upload-mini">
                        📁 Фото
                        <input type="file" accept="image/*" class="bg-file-inp" data-idx="${idx}" hidden>
                    </label>
                </div>
            </div>
            <button type="button" class="btn-del-asset del-bg-btn" data-idx="${idx}" title="Удалить">✕</button>
        </div>
    `).join("") || `<p class="empty-state">Фоны ещё не добавлены.</p>`;

    bgsContainer.querySelectorAll(".bg-name-inp").forEach(inp => {
        inp.addEventListener("input", (e) => {
            backgrounds[e.target.dataset.idx].name = e.target.value;
            randeazaToateScenele();
        });
    });

    bgsContainer.querySelectorAll(".bg-url-inp").forEach(inp => {
        inp.addEventListener("input", (e) => {
            backgrounds[e.target.dataset.idx].image = e.target.value.trim();
            randeazaListaFundaluri();
        });
    });

    bgsContainer.querySelectorAll(".bg-file-inp").forEach(inp => {
        inp.addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const idx = e.target.dataset.idx;
            backgrounds[idx].image = await proceseazaImagineLocal(file, 720, false);
            randeazaListaFundaluri();
        });
    });

    bgsContainer.querySelectorAll(".del-bg-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            backgrounds.splice(btn.dataset.idx, 1);
            randeazaListaFundaluri();
            randeazaToateScenele();
        });
    });
}

document.getElementById("add-character-btn").addEventListener("click", () => {
    characters.push({ id: `char_${Date.now()}`, name: `Персонаж ${characters.length + 1}`, image: "" });
    randeazaListaPersonaje();
    randeazaToateScenele();
});

document.getElementById("add-background-btn").addEventListener("click", () => {
    backgrounds.push({
        id: `bg_${Date.now()}`,
        name: `Фон ${backgrounds.length + 1}`,
        image: "linear-gradient(180deg, #1e1b4b, #311042)"
    });
    randeazaListaFundaluri();
    randeazaToateScenele();
});

// ==========================================
// 4. СОЗДАНИЕ ГЛАВ & СЦЕНЫ
// ==========================================
const scenesContainer = document.getElementById("scenes-container");
const chapterTitlesEditorBox = document.getElementById("chapter-titles-editor-box");

function randeazaEditorTitluriCapitole() {
    if (!chapterTitlesEditorBox) return;

    const uniqueCaps = [...new Set(scenes.map(sc => Math.max(1, Number(sc.chapter) || 1)))].sort((a, b) => a - b);
    uniqueCaps.forEach(cap => {
        if (!chapterTitles[cap]) {
            chapterTitles[cap] = `Глава ${cap}`;
        }
    });

    chapterTitlesEditorBox.innerHTML = `
        <div class="chapter-titles-header">
            <span>📖 Названия глав (по умолчанию: Глава 1, Глава 2...)</span>
        </div>
        <div class="chapter-titles-grid">
            ${uniqueCaps.map(cap => `
                <div class="chapter-title-field">
                    <span class="chapter-num-pill">Гл. ${cap}</span>
                    <input type="text" class="chapter-title-inp" data-cap="${cap}" value="${chapterTitles[cap]}" placeholder="Глава ${cap}">
                </div>
            `).join("")}
        </div>
    `;

    chapterTitlesEditorBox.querySelectorAll(".chapter-title-inp").forEach(inp => {
        inp.addEventListener("input", (e) => {
            const cap = Number(e.target.dataset.cap);
            chapterTitles[cap] = e.target.value.trim() || `Глава ${cap}`;
        });
    });
}

function creeazaPasGol(tip = "narrator") {
    return {
        id: `step_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        type: tip,
        characterId: characters[0]?.id || "",
        text: "",
        nextStepId: "",
        choices: tip === "choice" ? [
            { text: "Вариант 1", nextStepId: "" },
            { text: "Вариант 2", nextStepId: "" }
        ] : []
    };
}

function adaugaScenaNoua(dateExistente = null, defaultChapterNum = null) {
    sceneCounter++;
    const capNum = defaultChapterNum || (scenes.length > 0 ? Math.max(...scenes.map(s => Number(s.chapter) || 1)) : 1);
    if (!chapterTitles[capNum]) {
        chapterTitles[capNum] = `Глава ${capNum}`;
    }

    const scena = dateExistente || {
        id: `scene_${Date.now()}_${sceneCounter}`,
        chapter: capNum,
        name: `Сцена ${scenes.length + 1}`,
        backgroundId: backgrounds[0]?.id || "",
        protagonistId: characters[0]?.id || "",
        steps: [creeazaPasGol("narrator")]
    };
    scenes.push(scena);
    randeazaEditorTitluriCapitole();
    randeazaToateScenele();
}

function obtineOptiuniTinta(idCurent) {
    let html = `<option value="">⬇ Следующий по порядку</option>`;
    scenes.forEach((sc, sIdx) => {
        (sc.steps || []).forEach((st, pIdx) => {
            if (st.id === idCurent) return;
            const prev = (st.text || "...").slice(0, 26);
            html += `<option value="${st.id}">[Гл.${sc.chapter || 1} • Сцена ${sIdx + 1} - Шаг ${pIdx + 1}] ${prev}</option>`;
        });
    });
    html += `<option value="END">🏁 Конец главы</option>`;
    return html;
}

function randeazaToateScenele() {
    randeazaEditorTitluriCapitole();

    scenesContainer.innerHTML = scenes.map((sc, sIdx) => {
        const bgOptions = backgrounds.map(b =>
            `<option value="${b.id}" ${sc.backgroundId === b.id ? "selected" : ""}>${b.name}</option>`
        ).join("");

        const charOptions = characters.map(c =>
            `<option value="${c.id}" ${sc.protagonistId === c.id ? "selected" : ""}>${c.name}</option>`
        ).join("");

        const stepsHtml = (sc.steps || []).map((st, pIdx) => {
            const speakerSelect = characters.map(c =>
                `<option value="${c.id}" ${st.characterId === c.id ? "selected" : ""}>${c.name}</option>`
            ).join("");

            const targetOptions = obtineOptiuniTinta(st.id);

            let bodyHtml = "";
            if (st.type === "choice") {
                const choicesRows = (st.choices || []).map((ch, cIdx) => `
                    <div class="choice-branch-row">
                        <input type="text" class="ch-text-inp" data-s="${sIdx}" data-p="${pIdx}" data-c="${cIdx}" value="${ch.text}" placeholder="Текст варианта выбора...">
                        <select class="custom-select ch-target-sel" data-s="${sIdx}" data-p="${pIdx}" data-c="${cIdx}">
                            ${targetOptions}
                        </select>
                        <button type="button" class="btn-del-asset del-ch-btn" data-s="${sIdx}" data-p="${pIdx}" data-c="${cIdx}" title="Удалить вариант">✕</button>
                    </div>
                `).join("");

                bodyHtml = `
                    <input type="text" class="step-text-inp" data-s="${sIdx}" data-p="${pIdx}" value="${st.text}" placeholder="Вопрос выбора (например: Что ты ответишь?)">
                    <div class="choices-branch-list">${choicesRows}</div>
                    <button type="button" class="btn-secondary add-choice-branch-btn" data-s="${sIdx}" data-p="${pIdx}" style="margin-top:8px; font-size:0.8rem;">+ Добавить вариант ответа</button>
                `;
            } else {
                bodyHtml = `
                    ${st.type === "dialog" ? `
                        <select class="custom-select step-char-sel" data-s="${sIdx}" data-p="${pIdx}" style="margin-bottom:8px;">
                            <option value="">-- Выберите говорящего персонажа --</option>
                            ${speakerSelect}
                        </select>
                    ` : ""}
                    <textarea rows="2" class="custom-textarea step-text-inp" data-s="${sIdx}" data-p="${pIdx}" placeholder="${st.type === 'narrator' ? 'Текст автора / повествование...' : 'Реплика персонажа...'}">${st.text}</textarea>
                    <div class="step-jump-row">
                        <span>После этой реплики перейти к:</span>
                        <select class="custom-select step-target-sel" data-s="${sIdx}" data-p="${pIdx}">
                            ${targetOptions}
                        </select>
                    </div>
                `;
            }

            return `
                <div class="step-card step-type-${st.type}">
                    <div class="step-card-header">
                        <span class="step-badge">#${pIdx + 1}</span>
                        <select class="custom-select step-type-sel" data-s="${sIdx}" data-p="${pIdx}" style="width: auto; padding: 5px 10px;">
                            <option value="narrator" ${st.type === "narrator" ? "selected" : ""}>📖 Текст автора</option>
                            <option value="dialog" ${st.type === "dialog" ? "selected" : ""}>💬 Реплика персонажа</option>
                            <option value="choice" ${st.type === "choice" ? "selected" : ""}>🔀 Выбор (Развилка)</option>
                        </select>
                        <button type="button" class="btn-del-asset del-step-btn" data-s="${sIdx}" data-p="${pIdx}" title="Удалить шаг">✕</button>
                    </div>
                    ${bodyHtml}
                </div>
            `;
        }).join("");

        return `
        <div class="scene-card">
            <div class="scene-card-header">
                <input type="text" class="scene-name-inp" data-s="${sIdx}" value="${sc.name}">
                <button type="button" class="btn-delete del-scene-btn" data-s="${sIdx}">Удалить сцену</button>
            </div>

            <div class="form-row-3">
                <div class="input-group">
                    <label>Номер главы</label>
                    <input type="number" min="1" class="scene-chapter-inp" data-s="${sIdx}" value="${sc.chapter || 1}">
                </div>

                <div class="input-group">
                    <label>Фон сцены</label>
                    <select class="custom-select scene-bg-sel" data-s="${sIdx}">
                        <option value="">-- Фон по умолчанию --</option>
                        ${bgOptions}
                    </select>
                </div>

                <div class="input-group">
                    <label>Главный герой в этой сцене (Слева)</label>
                    <select class="custom-select scene-protag-sel" data-s="${sIdx}">
                        <option value="">-- Никто / Все справа --</option>
                        ${charOptions}
                    </select>
                </div>
            </div>

            <div class="steps-list-wrapper">
                ${stepsHtml}
            </div>

            <div class="add-step-toolbar">
                <button type="button" class="btn-secondary add-step-btn" data-s="${sIdx}" data-type="narrator">+ 📖 Автор</button>
                <button type="button" class="btn-secondary add-step-btn" data-s="${sIdx}" data-type="dialog">+ 💬 Диалог</button>
                <button type="button" class="btn-secondary add-step-btn" data-s="${sIdx}" data-type="choice">+ 🔀 Выбор</button>
            </div>
        </div>
        `;
    }).join("");

    scenes.forEach((sc, sIdx) => {
        (sc.steps || []).forEach((st, pIdx) => {
            if (st.type === "choice") {
                (st.choices || []).forEach((ch, cIdx) => {
                    const sel = scenesContainer.querySelector(`.ch-target-sel[data-s="${sIdx}"][data-p="${pIdx}"][data-c="${cIdx}"]`);
                    if (sel) sel.value = ch.nextStepId || "";
                });
            } else {
                const sel = scenesContainer.querySelector(`.step-target-sel[data-s="${sIdx}"][data-p="${pIdx}"]`);
                if (sel) sel.value = st.nextStepId || "";
            }
        });
    });

    ataseazaEvenimenteScene();
}

function ataseazaEvenimenteScene() {
    scenesContainer.querySelectorAll(".scene-name-inp").forEach(el => {
        el.addEventListener("input", e => scenes[e.target.dataset.s].name = e.target.value);
    });
    scenesContainer.querySelectorAll(".scene-chapter-inp").forEach(el => {
        el.addEventListener("input", e => {
            scenes[e.target.dataset.s].chapter = parseInt(e.target.value) || 1;
            randeazaEditorTitluriCapitole();
        });
    });
    scenesContainer.querySelectorAll(".scene-bg-sel").forEach(el => {
        el.addEventListener("change", e => scenes[e.target.dataset.s].backgroundId = e.target.value);
    });
    scenesContainer.querySelectorAll(".scene-protag-sel").forEach(el => {
        el.addEventListener("change", e => scenes[e.target.dataset.s].protagonistId = e.target.value);
    });
    scenesContainer.querySelectorAll(".del-scene-btn").forEach(el => {
        el.addEventListener("click", e => {
            if (scenes.length <= 1) return alert("В новелле должна быть хотя бы одна сцена!");
            scenes.splice(e.target.dataset.s, 1);
            randeazaToateScenele();
        });
    });

    scenesContainer.querySelectorAll(".add-step-btn").forEach(el => {
        el.addEventListener("click", e => {
            const s = e.target.dataset.s;
            scenes[s].steps.push(creeazaPasGol(e.target.dataset.type));
            randeazaToateScenele();
        });
    });
    scenesContainer.querySelectorAll(".del-step-btn").forEach(el => {
        el.addEventListener("click", e => {
            const { s, p } = e.target.dataset;
            scenes[s].steps.splice(p, 1);
            randeazaToateScenele();
        });
    });
    scenesContainer.querySelectorAll(".step-type-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { s, p } = e.target.dataset;
            const newType = e.target.value;
            scenes[s].steps[p].type = newType;
            if (newType === "choice" && (!scenes[s].steps[p].choices || scenes[s].steps[p].choices.length === 0)) {
                scenes[s].steps[p].choices = [{ text: "Вариант 1", nextStepId: "" }];
            }
            randeazaToateScenele();
        });
    });
    scenesContainer.querySelectorAll(".step-char-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { s, p } = e.target.dataset;
            scenes[s].steps[p].characterId = e.target.value;
        });
    });
    scenesContainer.querySelectorAll(".step-text-inp").forEach(el => {
        el.addEventListener("input", e => {
            const { s, p } = e.target.dataset;
            scenes[s].steps[p].text = e.target.value;
        });
    });
    scenesContainer.querySelectorAll(".step-target-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { s, p } = e.target.dataset;
            scenes[s].steps[p].nextStepId = e.target.value;
        });
    });

    scenesContainer.querySelectorAll(".add-choice-branch-btn").forEach(el => {
        el.addEventListener("click", e => {
            const { s, p } = e.target.dataset;
            scenes[s].steps[p].choices.push({ text: "Новый вариант", nextStepId: "" });
            randeazaToateScenele();
        });
    });
    scenesContainer.querySelectorAll(".del-ch-btn").forEach(el => {
        el.addEventListener("click", e => {
            const { s, p, c } = e.target.dataset;
            scenes[s].steps[p].choices.splice(c, 1);
            randeazaToateScenele();
        });
    });
    scenesContainer.querySelectorAll(".ch-text-inp").forEach(el => {
        el.addEventListener("input", e => {
            const { s, p, c } = e.target.dataset;
            scenes[s].steps[p].choices[c].text = e.target.value;
        });
    });
    scenesContainer.querySelectorAll(".ch-target-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { s, p, c } = e.target.dataset;
            scenes[s].steps[p].choices[c].nextStepId = e.target.value;
        });
    });
}

document.getElementById("add-scene-btn").addEventListener("click", () => adaugaScenaNoua());

function getDraftsStorageKey(uid) {
    return `fanry_drafts_${uid}`;
}

function getAllUserDrafts(uid) {
    try {
        return JSON.parse(localStorage.getItem(getDraftsStorageKey(uid)) || "{}");
    } catch {
        return {};
    }
}

function saveAllUserDrafts(uid, draftsObj) {
    localStorage.setItem(getDraftsStorageKey(uid), JSON.stringify(draftsObj));
}

onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    currentUser = user;

    if (editStoryId) {
        if (isNewChapterMode) {
            document.getElementById("editor-page-title").innerText = "📖 Создать новую главу";
            ascundeSectiunileDeConfigurare();
        } else if (isDraftMode) {
            document.getElementById("editor-page-title").innerText = focusChapterParam
                ? `📝 Черновик: Глава ${focusChapterParam}`
                : "📝 Редактирование черновика";
            ascundeSectiunileDeConfigurare();
        } else {
            document.getElementById("editor-page-title").innerText = "✏️ Редактировать новеллу";
        }
        document.getElementById("save-story-btn").innerText = "🚀 Сохранить и опубликовать все главы";
        await incarcaPovesteExistenta(editStoryId);
    } else {
        // Nuvelă complet nouă: arătăm secțiunile inițiale pentru introducerea datelor
        characters = [
            { id: "char_default_1", name: "Героиня", image: "" },
            { id: "char_default_2", name: "Таинственный незнакомец", image: "" }
        ];
        backgrounds = [
            { id: "bg_default_1", name: "Ночное небо", image: "linear-gradient(180deg, #1e1b4b, #311042)" },
            { id: "bg_default_2", name: "Багровый закат", image: "linear-gradient(180deg, #450a0a, #7c2d12)" }
        ];
        chapterTitles = { 1: "Глава 1" };
        randeazaListaPersonaje();
        randeazaListaFundaluri();
        adaugaScenaNoua(null, 1);
    }
    actualizeazaPreviewDesign();
});

async function incarcaPovesteExistenta(id) {
    try {
        const docSnap = await getDoc(doc(db, "stories", id));
        if (!docSnap.exists()) {
            alert("История не найдена!");
            window.location.href = "dashboard.html";
            return;
        }

        const publishedData = docSnap.data();
        if (publishedData.authorId !== currentUser.uid) {
            alert("У вас нет прав на редактирование этой истории.");
            window.location.href = "dashboard.html";
            return;
        }

        const allDrafts = getAllUserDrafts(currentUser.uid);
        const draftData = allDrafts[id];
        const baseData = (isDraftMode && draftData) ? { ...publishedData, ...draftData } : publishedData;

        document.getElementById("story-title").value = baseData.title || "";
        document.getElementById("story-genre").value = traduceGen(baseData.genre);
        document.getElementById("story-total-chapters").value = baseData.totalChapters || 1;
        document.getElementById("story-desc").value = baseData.description || "";

        chapterTitles = { ...(publishedData.chapterTitles || {}), ...(draftData?.chapterTitles || {}) };

        if (baseData.coverImage) {
            if (!baseData.coverImage.startsWith("data:")) coverUrlInput.value = baseData.coverImage;
            actualizeazaPreviewCoperta(baseData.coverImage);
        }

        if (baseData.design) {
            design = { ...design, ...baseData.design };
            boxColorInput.value = design.boxColor;
            textColorInput.value = design.textColor;
            badgeColorInput.value = design.badgeColor;
            opacityInput.value = design.opacity;
            document.querySelectorAll(".shape-btn").forEach(b => {
                b.classList.toggle("active", b.dataset.shape === design.shape);
            });
        }

        characters = Array.isArray(baseData.characters) ? baseData.characters : [];
        backgrounds = Array.isArray(baseData.backgrounds) ? baseData.backgrounds : [];

        const publishedScenes = Array.isArray(publishedData.scenes) ? publishedData.scenes : [];
        const draftScenes = (draftData && Array.isArray(draftData.draftScenes)) ? draftData.draftScenes : [];

        const draftChaptersSet = new Set(draftScenes.map(sc => Math.max(1, Number(sc.chapter) || 1)));
        const mergedScenes = [
            ...publishedScenes.filter(sc => !draftChaptersSet.has(Math.max(1, Number(sc.chapter) || 1))),
            ...draftScenes
        ].sort((a, b) => (Number(a.chapter) || 1) - (Number(b.chapter) || 1));

        if (mergedScenes.length > 0) {
            scenes = mergedScenes.map((sc, idx) => {
                if (Array.isArray(sc.steps)) return sc;
                return {
                    id: `legacy_sc_${idx}`,
                    chapter: sc.chapter || 1,
                    name: `Сцена ${idx + 1}`,
                    backgroundId: "",
                    protagonistId: "",
                    steps: [{
                        id: `legacy_st_${idx}`,
                        type: "narrator",
                        characterId: "",
                        text: sc.text || "",
                        nextStepId: "",
                        choices: (sc.choices || []).map(c => ({ text: typeof c === "string" ? c : c.text, nextStepId: "" }))
                    }]
                };
            });
        }

        // Dacă s-a intrat cu "+ Создать новую главу", creăm automat următorul capitol (ex: Глава 2)
        if (isNewChapterMode) {
            const maxCapExisting = scenes.length > 0 ? Math.max(...scenes.map(s => Number(s.chapter) || 1)) : 0;
            const nextCapNumber = maxCapExisting + 1;
            chapterTitles[nextCapNumber] = `Глава ${nextCapNumber}`;

            const currentTotal = parseInt(document.getElementById("story-total-chapters").value) || 1;
            if (nextCapNumber > currentTotal) {
                document.getElementById("story-total-chapters").value = nextCapNumber;
            }

            adaugaScenaNoua(null, nextCapNumber);
        } else if (scenes.length === 0) {
            adaugaScenaNoua(null, 1);
        }

        randeazaListaPersonaje();
        randeazaListaFundaluri();
        randeazaToateScenele();
    } catch (err) {
        console.error(err);
        alert("Ошибка загрузки: " + err.message);
    }
}

document.getElementById("save-draft-btn").addEventListener("click", async () => {
    const statusEl = document.getElementById("editor-status");
    const draftBtn = document.getElementById("save-draft-btn");

    const title = document.getElementById("story-title").value.trim();
    const genre = document.getElementById("story-genre").value;
    const totalChapters = parseInt(document.getElementById("story-total-chapters").value) || 1;
    const description = document.getElementById("story-desc").value.trim();

    if (!title || !description) {
        statusEl.style.color = "#f87171";
        statusEl.innerText = "Пожалуйста, заполните название и описание новеллы.";
        return;
    }

    draftBtn.disabled = true;
    draftBtn.innerText = "Сохранение в черновики...";
    statusEl.innerText = "";

    try {
        let targetStoryId = editStoryId;
        let publishedScenes = [];

        if (!targetStoryId) {
            const newDocRef = await addDoc(collection(db, "stories"), {
                title,
                genre,
                totalChapters,
                description,
                coverImage: coverImageData,
                design,
                characters,
                backgrounds,
                chapterTitles,
                scenes: [],
                authorId: currentUser.uid,
                authorName: currentUser.displayName || currentUser.email.split("@")[0],
                createdAt: serverTimestamp()
            });
            targetStoryId = newDocRef.id;
        } else {
            const snap = await getDoc(doc(db, "stories", targetStoryId));
            if (snap.exists()) {
                publishedScenes = Array.isArray(snap.data().scenes) ? snap.data().scenes : [];
            }
        }

        const publishedJsonByChapter = {};
        publishedScenes.forEach(sc => {
            const cap = Math.max(1, Number(sc.chapter) || 1);
            if (!publishedJsonByChapter[cap]) publishedJsonByChapter[cap] = [];
            publishedJsonByChapter[cap].push(sc);
        });

        const currentByChapter = {};
        scenes.forEach(sc => {
            const cap = Math.max(1, Number(sc.chapter) || 1);
            if (!currentByChapter[cap]) currentByChapter[cap] = [];
            currentByChapter[cap].push(sc);
        });

        let draftScenesToSave = [];
        Object.keys(currentByChapter).forEach(capKey => {
            const cap = Number(capKey);
            const isIdenticalToPublished =
                publishedJsonByChapter[cap] &&
                JSON.stringify(publishedJsonByChapter[cap]) === JSON.stringify(currentByChapter[cap]);

            if (!isIdenticalToPublished) {
                draftScenesToSave = draftScenesToSave.concat(currentByChapter[cap]);
            }
        });

        if (draftScenesToSave.length === 0 && scenes.length > 0) {
            draftScenesToSave = [...scenes];
        }

        const allDrafts = getAllUserDrafts(currentUser.uid);
        allDrafts[targetStoryId] = {
            title,
            genre,
            totalChapters,
            description,
            coverImage: coverImageData,
            design,
            characters,
            backgrounds,
            chapterTitles,
            draftScenes: draftScenesToSave,
            updatedAt: Date.now()
        };
        saveAllUserDrafts(currentUser.uid, allDrafts);

        window.location.href = "dashboard.html";
    } catch (err) {
        console.error(err);
        statusEl.style.color = "#f87171";
        statusEl.innerText = "Ошибка сохранения черновика: " + err.message;
        draftBtn.disabled = false;
        draftBtn.innerText = "📝 Сохранить в черновики (без публикации)";
    }
});

document.getElementById("story-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById("editor-status");
    const saveBtn = document.getElementById("save-story-btn");

    const title = document.getElementById("story-title").value.trim();
    const genre = document.getElementById("story-genre").value;
    const totalChapters = parseInt(document.getElementById("story-total-chapters").value) || 1;
    const description = document.getElementById("story-desc").value.trim();

    if (!title || !description) {
        statusEl.style.color = "#f87171";
        statusEl.innerText = "Пожалуйста, заполните название и описание новеллы.";
        return;
    }

    saveBtn.disabled = true;
    saveBtn.innerText = "Публикация...";
    statusEl.innerText = "";

    const maxSceneChapter = scenes.length > 0 ? Math.max(...scenes.map(s => Number(s.chapter) || 1)) : 1;

    const storyPayload = {
        title,
        genre,
        totalChapters: Math.max(totalChapters, maxSceneChapter),
        description,
        coverImage: coverImageData,
        design,
        characters,
        backgrounds,
        chapterTitles,
        scenes,
        authorId: currentUser.uid,
        authorName: currentUser.displayName || currentUser.email.split("@")[0]
    };

    try {
        if (editStoryId) {
            await updateDoc(doc(db, "stories", editStoryId), {
                ...storyPayload,
                updatedAt: serverTimestamp()
            });

            const allDrafts = getAllUserDrafts(currentUser.uid);
            delete allDrafts[editStoryId];
            saveAllUserDrafts(currentUser.uid, allDrafts);
        } else {
            await addDoc(collection(db, "stories"), {
                ...storyPayload,
                createdAt: serverTimestamp()
            });
        }
        window.location.href = "dashboard.html";
    } catch (err) {
        console.error(err);
        statusEl.innerText = "Ошибка публикации (проверьте, чтобы размер картинок не превышал 1 МБ суммарно): " + err.message;
        saveBtn.disabled = false;
        saveBtn.innerText = "🚀 Сохранить и опубликовать все главы";
    }
});