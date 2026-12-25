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

// Structură ierarhică: chapters = [ { number: 1, title: "Глава 1", collapsed: false, scenes: [...] } ]
let chapters = [];
// Păstrăm în memorie capitolele vechi ascunse atunci când creatorul adaugă un capitol nou sau editează un singur capitol din ciorne
let hiddenExistingChapters = [];
let hiddenExistingChapterTitles = {};

let design = {
    shape: "parchment",
    boxColor: "#d6d6dc",
    textColor: "#181820",
    badgeColor: "#1e222d",
    opacity: 95
};

// SVG săgețică identică cu imaginea atașată (în stânga când e restrânsă, în jos când e deschisă)
const CHEVRON_LEFT_SVG = `
<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="15 18 9 12 15 6"></polyline>
</svg>
`;

const toggleNovelSettingsBtn = document.getElementById("toggle-novel-settings-btn");
const closeNovelSettingsBtn = document.getElementById("close-novel-settings-btn");
const novelSettingsDashboard = document.getElementById("novel-settings-dashboard");

const secBasicInfo = document.getElementById("sec-basic-info");
const secCharacters = document.getElementById("sec-characters");
const secBackgrounds = document.getElementById("sec-backgrounds");
const secDialogDesign = document.getElementById("sec-dialog-design");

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

// ==========================================
// 🗜 COMPRESIE AUTOMATĂ IMAGINI (WebP / JPEG / PNG)
// Păstrează documentul Firestore sub limita de 1 MB
// ==========================================
function proceseazaImagineLocal(file, maxWidth = 720, pastreazaTransparenta = false, quality = 0.72) {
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

                // WebP suportă și transparență și comprimă de ~3-5 ori mai bine decât PNG
                let webpUrl = canvas.toDataURL("image/webp", quality);
                if (webpUrl.startsWith("data:image/webp")) {
                    resolve(webpUrl);
                    return;
                }

                // Fallback dacă browserul nu suportă WebP
                if (pastreazaTransparenta) {
                    resolve(canvas.toDataURL("image/png"));
                } else {
                    resolve(canvas.toDataURL("image/jpeg", quality));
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
    const dataUrl = await proceseazaImagineLocal(file, 700, false, 0.72);
    coverUrlInput.value = "";
    actualizeazaPreviewCoperta(dataUrl);
    declanseazaAutosave();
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
        declanseazaAutosave();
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
            randeazaToateCapitolele();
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
            characters[idx].image = await proceseazaImagineLocal(file, 450, true, 0.7);
            randeazaListaPersonaje();
            declanseazaAutosave();
        });
    });

    charsContainer.querySelectorAll(".del-char-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            characters.splice(btn.dataset.idx, 1);
            randeazaListaPersonaje();
            randeazaToateCapitolele();
            declanseazaAutosave();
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
            randeazaToateCapitolele();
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
            backgrounds[idx].image = await proceseazaImagineLocal(file, 720, false, 0.72);
            randeazaListaFundaluri();
            declanseazaAutosave();
        });
    });

    bgsContainer.querySelectorAll(".del-bg-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            backgrounds.splice(btn.dataset.idx, 1);
            randeazaListaFundaluri();
            randeazaToateCapitolele();
            declanseazaAutosave();
        });
    });
}

document.getElementById("add-character-btn").addEventListener("click", () => {
    characters.push({ id: `char_${Date.now()}`, name: `Персонаж ${characters.length + 1}`, image: "" });
    randeazaListaPersonaje();
    randeazaToateCapitolele();
    declanseazaAutosave();
});

document.getElementById("add-background-btn").addEventListener("click", () => {
    backgrounds.push({
        id: `bg_${Date.now()}`,
        name: `Фон ${backgrounds.length + 1}`,
        image: "linear-gradient(180deg, #1e1b4b, #311042)"
    });
    randeazaListaFundaluri();
    randeazaToateCapitolele();
    declanseazaAutosave();
});

// ==========================================
// 4. ИЕРАРХИЯ: ГЛАВЫ -> СЦЕНЫ -> ШАГИ
// ==========================================
const chaptersContainer = document.getElementById("chapters-container");
const addChapterBtn = document.getElementById("add-chapter-btn");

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

function creeazaScenaGoala(chapterNum, sceneIndexInChapter = 1) {
    sceneCounter++;
    return {
        id: `scene_${Date.now()}_${sceneCounter}`,
        chapter: chapterNum,
        name: `Сцена ${sceneIndexInChapter}`,
        backgroundId: backgrounds[0]?.id || "",
        protagonistId: characters[0]?.id || "",
        collapsed: false,
        steps: [creeazaPasGol("narrator")]
    };
}

function adaugaCapitolNou(chapterNum = null, customTitle = null) {
    const existingMax = Math.max(
        0,
        ...chapters.map(c => Number(c.number) || 0),
        ...hiddenExistingChapters.map(c => Number(c.number) || 0)
    );
    const nextNum = chapterNum || (existingMax + 1);
    const title = customTitle || `Глава ${nextNum}`;

    chapters.push({
        number: nextNum,
        title,
        collapsed: false,
        scenes: [creeazaScenaGoala(nextNum, 1)]
    });
    randeazaToateCapitolele();
    declanseazaAutosave();
}

if (addChapterBtn) {
    addChapterBtn.addEventListener("click", () => adaugaCapitolNou());
}

// Opțiunile de salt sunt din capitolul curent (pentru a păstra capitolul izolat și clar)
function obtineOptiuniTintaInCapitol(capObj, idStepCurent) {
    let html = `<option value="">⬇ Следующий по порядку</option>`;
    (capObj.scenes || []).forEach((sc, sIdx) => {
        (sc.steps || []).forEach((st, pIdx) => {
            if (st.id === idStepCurent) return;
            const rawText = (st.text || "...").trim();
            const prev = rawText.length > 18 ? rawText.slice(0, 18) + "..." : rawText;
            html += `<option value="${st.id}">[Сц.${sIdx + 1} #${pIdx + 1}] ${prev}</option>`;
        });
    });
    html += `<option value="END">🏁 Конец главы</option>`;
    return html;
}

function randeazaToateCapitolele() {
    const esteIzolatPeUnSingurCapitol = isNewChapterMode || (isDraftMode && focusChapterParam > 0);

    if (addChapterBtn) {
        addChapterBtn.style.display = esteIzolatPeUnSingurCapitol ? "none" : "inline-block";
    }

    if (chapters.length === 0) {
        chaptersContainer.innerHTML = `
            <div class="empty-chapters-placeholder">
                <p>Главы пока не добавлены. Вы можете сохранить или опубликовать новеллу сейчас, а главы добавить позже — или нажмите <strong>«+ Добавить главу»</strong>.</p>
            </div>
        `;
        return;
    }

    chaptersContainer.innerHTML = chapters.map((cap, cIdx) => {
        const scenesHtml = (cap.scenes || []).map((sc, sIdx) => {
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

                const targetOptions = obtineOptiuniTintaInCapitol(cap, st.id);

                let bodyHtml = "";
                if (st.type === "choice") {
                    const choicesRows = (st.choices || []).map((ch, chIdx) => `
                        <div class="choice-branch-row">
                            <input type="text" class="ch-text-inp" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" data-c="${chIdx}" value="${ch.text}" placeholder="Текст варианта выбора...">
                            <select class="custom-select ch-target-sel" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" data-c="${chIdx}">
                                ${targetOptions}
                            </select>
                            <button type="button" class="btn-del-asset del-ch-btn" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" data-c="${chIdx}" title="Удалить вариант">✕</button>
                        </div>
                    `).join("");

                    bodyHtml = `
                        <input type="text" class="step-text-inp" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" value="${st.text}" placeholder="Вопрос выбора (например: Что ты ответишь?)">
                        <div class="choices-branch-list">${choicesRows}</div>
                        <button type="button" class="btn-secondary add-choice-branch-btn" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" style="margin-top:8px; font-size:0.8rem;">+ Добавить вариант ответа</button>
                    `;
                } else {
                    bodyHtml = `
                        ${st.type === "dialog" ? `
                            <select class="custom-select step-char-sel" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" style="margin-bottom:8px;">
                                <option value="">-- Выберите говорящего персонажа --</option>
                                ${speakerSelect}
                            </select>
                        ` : ""}
                        <textarea rows="2" class="custom-textarea step-text-inp" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" placeholder="${st.type === 'narrator' ? 'Текст автора / повествование...' : 'Реплика персонажа...'}">${st.text}</textarea>
                        <div class="step-jump-row">
                            <span>После этой реплики перейти к:</span>
                            <select class="custom-select step-target-sel" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}">
                                ${targetOptions}
                            </select>
                        </div>
                    `;
                }

                const previewRaw = (st.text || "Пустой блок...").trim();
                const previewShort = previewRaw.length > 48 ? previewRaw.slice(0, 48) + "…" : previewRaw;

                return `
                    <div class="step-card step-type-${st.type}" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}">
                        <div class="step-card-header">
                            <span class="drag-handle step-drag-handle" title="Потяните, чтобы переместить" draggable="true">⋮⋮</span>
                            <span class="step-badge">#${pIdx + 1}</span>
                            <select class="custom-select step-type-sel" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" style="width: auto; padding: 5px 10px;">
                                <option value="narrator" ${st.type === "narrator" ? "selected" : ""}>📖 Текст автора</option>
                                <option value="dialog" ${st.type === "dialog" ? "selected" : ""}>💬 Реплика персонажа</option>
                                <option value="choice" ${st.type === "choice" ? "selected" : ""}>🔀 Выбор (Развилка)</option>
                            </select>
                            <div class="step-collapsed-preview">${previewShort}</div>
                            <button type="button" class="btn-del-asset del-step-btn" data-cap="${cIdx}" data-s="${sIdx}" data-p="${pIdx}" title="Удалить шаг">✕</button>
                        </div>
                        <div class="step-collapsible-body">
                            ${bodyHtml}
                        </div>
                    </div>
                `;
            }).join("");

            return `
            <div class="scene-card" data-cap="${cIdx}" data-s="${sIdx}">
                <div class="scene-card-header">
                    <div class="collapse-title-group">
                        <span class="drag-handle scene-drag-handle" title="Потяните, чтобы переместить сцену" draggable="true">⋮⋮</span>
                        <button type="button" class="chevron-toggle-btn toggle-scene-btn ${sc.collapsed ? "" : "expanded"}" data-cap="${cIdx}" data-s="${sIdx}" title="Свернуть / развернуть сцену">
                            ${CHEVRON_LEFT_SVG}
                        </button>
                        <input type="text" class="scene-name-inp" data-cap="${cIdx}" data-s="${sIdx}" value="${sc.name}">
                    </div>
                    <button type="button" class="btn-delete del-scene-btn" data-cap="${cIdx}" data-s="${sIdx}">Удалить сцену</button>
                </div>

                <div class="scene-collapsible-body" style="display: ${sc.collapsed ? "none" : "flex"};">
                    <div class="form-row-2">
                        <div class="input-group">
                            <label>Фон сцены</label>
                            <select class="custom-select scene-bg-sel" data-cap="${cIdx}" data-s="${sIdx}">
                                <option value="">-- Фон по умолчанию --</option>
                                ${bgOptions}
                            </select>
                        </div>

                        <div class="input-group">
                            <label>Главный герой в этой сцене (Слева)</label>
                            <select class="custom-select scene-protag-sel" data-cap="${cIdx}" data-s="${sIdx}">
                                <option value="">-- Никто / Все справа --</option>
                                ${charOptions}
                            </select>
                        </div>
                    </div>

                    <div class="steps-list-wrapper">
                        ${stepsHtml}
                    </div>

                    <div class="add-step-toolbar">
                        <button type="button" class="btn-secondary add-step-btn" data-cap="${cIdx}" data-s="${sIdx}" data-type="narrator">+ 📖 Автор</button>
                        <button type="button" class="btn-secondary add-step-btn" data-cap="${cIdx}" data-s="${sIdx}" data-type="dialog">+ 💬 Диалог</button>
                        <button type="button" class="btn-secondary add-step-btn" data-cap="${cIdx}" data-s="${sIdx}" data-type="choice">+ 🔀 Выбор</button>
                    </div>
                </div>
            </div>
            `;
        }).join("");

        return `
        <div class="chapter-editor-card">
            <div class="chapter-card-header">
                <div class="collapse-title-group">
                    <button type="button" class="chevron-toggle-btn toggle-chapter-btn ${cap.collapsed ? "" : "expanded"}" data-cap="${cIdx}" title="Свернуть / развернуть главу">
                        ${CHEVRON_LEFT_SVG}
                    </button>
                    <span class="chapter-num-pill">Гл. ${cap.number}</span>
                    <input type="text" class="chapter-name-inp" data-cap="${cIdx}" value="${cap.title}" placeholder="Глава ${cap.number}">
                </div>

                <div class="chapter-header-right-btns">
                    <button type="button" class="btn-secondary add-scene-in-cap-btn" data-cap="${cIdx}">+ Добавить сцену</button>
                    ${!esteIzolatPeUnSingurCapitol ? `<button type="button" class="btn-delete del-chapter-btn" data-cap="${cIdx}" title="Удалить главу">Удалить главу</button>` : ""}
                </div>
            </div>

            <div class="chapter-collapsible-body" style="display: ${cap.collapsed ? "none" : "flex"};">
                ${scenesHtml}
            </div>
        </div>
        `;
    }).join("");

    chapters.forEach((cap, cIdx) => {
        (cap.scenes || []).forEach((sc, sIdx) => {
            (sc.steps || []).forEach((st, pIdx) => {
                if (st.type === "choice") {
                    (st.choices || []).forEach((ch, chIdx) => {
                        const sel = chaptersContainer.querySelector(`.ch-target-sel[data-cap="${cIdx}"][data-s="${sIdx}"][data-p="${pIdx}"][data-c="${chIdx}"]`);
                        if (sel) sel.value = ch.nextStepId || "";
                    });
                } else {
                    const sel = chaptersContainer.querySelector(`.step-target-sel[data-cap="${cIdx}"][data-s="${sIdx}"][data-p="${pIdx}"]`);
                    if (sel) sel.value = st.nextStepId || "";
                }
            });
        });
    });

    ataseazaEvenimenteCapitoleSiScene();
}

function ataseazaEvenimenteCapitoleSiScene() {
    chaptersContainer.querySelectorAll(".toggle-chapter-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const cIdx = btn.dataset.cap;
            chapters[cIdx].collapsed = !chapters[cIdx].collapsed;
            randeazaToateCapitolele();
        });
    });

    chaptersContainer.querySelectorAll(".toggle-scene-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const { cap, s } = btn.dataset;
            chapters[cap].scenes[s].collapsed = !chapters[cap].scenes[s].collapsed;
            randeazaToateCapitolele();
        });
    });

    chaptersContainer.querySelectorAll(".chapter-name-inp").forEach(inp => {
        inp.addEventListener("input", (e) => {
            const cIdx = e.target.dataset.cap;
            chapters[cIdx].title = e.target.value;
        });
    });

    chaptersContainer.querySelectorAll(".add-scene-in-cap-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const cIdx = btn.dataset.cap;
            const capObj = chapters[cIdx];
            capObj.collapsed = false;
            capObj.scenes.push(creeazaScenaGoala(capObj.number, capObj.scenes.length + 1));
            randeazaToateCapitolele();
            declanseazaAutosave();
        });
    });

    chaptersContainer.querySelectorAll(".del-chapter-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const cIdx = btn.dataset.cap;
            if (confirm(`Удалить «${chapters[cIdx].title}» и все её сцены?`)) {
                chapters.splice(cIdx, 1);
                randeazaToateCapitolele();
                declanseazaAutosave();
            }
        });
    });

    chaptersContainer.querySelectorAll(".scene-name-inp").forEach(el => {
        el.addEventListener("input", e => {
            const { cap, s } = e.target.dataset;
            chapters[cap].scenes[s].name = e.target.value;
        });
    });
    chaptersContainer.querySelectorAll(".scene-bg-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { cap, s } = e.target.dataset;
            chapters[cap].scenes[s].backgroundId = e.target.value;
        });
    });
    chaptersContainer.querySelectorAll(".scene-protag-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { cap, s } = e.target.dataset;
            chapters[cap].scenes[s].protagonistId = e.target.value;
        });
    });
    chaptersContainer.querySelectorAll(".del-scene-btn").forEach(el => {
        el.addEventListener("click", e => {
            const { cap, s } = e.target.dataset;
            if (chapters[cap].scenes.length <= 1) return alert("В главе должна быть хотя бы одна сцена!");
            chapters[cap].scenes.splice(s, 1);
            randeazaToateCapitolele();
            declanseazaAutosave();
        });
    });

    chaptersContainer.querySelectorAll(".add-step-btn").forEach(el => {
        el.addEventListener("click", e => {
            const { cap, s, type } = e.target.dataset;
            chapters[cap].scenes[s].steps.push(creeazaPasGol(type));
            randeazaToateCapitolele();
            declanseazaAutosave();
        });
    });
    chaptersContainer.querySelectorAll(".del-step-btn").forEach(el => {
        el.addEventListener("click", e => {
            const { cap, s, p } = e.target.dataset;
            chapters[cap].scenes[s].steps.splice(p, 1);
            randeazaToateCapitolele();
            declanseazaAutosave();
        });
    });
    chaptersContainer.querySelectorAll(".step-type-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { cap, s, p } = e.target.dataset;
            const newType = e.target.value;
            chapters[cap].scenes[s].steps[p].type = newType;
            if (newType === "choice" && (!chapters[cap].scenes[s].steps[p].choices || chapters[cap].scenes[s].steps[p].choices.length === 0)) {
                chapters[cap].scenes[s].steps[p].choices = [{ text: "Вариант 1", nextStepId: "" }];
            }
            randeazaToateCapitolele();
        });
    });
    chaptersContainer.querySelectorAll(".step-char-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { cap, s, p } = e.target.dataset;
            chapters[cap].scenes[s].steps[p].characterId = e.target.value;
        });
    });
    chaptersContainer.querySelectorAll(".step-text-inp").forEach(el => {
        el.addEventListener("input", e => {
            const { cap, s, p } = e.target.dataset;
            chapters[cap].scenes[s].steps[p].text = e.target.value;
        });
    });
    chaptersContainer.querySelectorAll(".step-target-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { cap, s, p } = e.target.dataset;
            chapters[cap].scenes[s].steps[p].nextStepId = e.target.value;
        });
    });

    chaptersContainer.querySelectorAll(".add-choice-branch-btn").forEach(el => {
        el.addEventListener("click", e => {
            const { cap, s, p } = e.target.dataset;
            chapters[cap].scenes[s].steps[p].choices.push({ text: "Новый вариант", nextStepId: "" });
            randeazaToateCapitolele();
            declanseazaAutosave();
        });
    });
    chaptersContainer.querySelectorAll(".del-ch-btn").forEach(el => {
        el.addEventListener("click", e => {
            const { cap, s, p, c } = e.target.dataset;
            chapters[cap].scenes[s].steps[p].choices.splice(c, 1);
            randeazaToateCapitolele();
            declanseazaAutosave();
        });
    });
    chaptersContainer.querySelectorAll(".ch-text-inp").forEach(el => {
        el.addEventListener("input", e => {
            const { cap, s, p, c } = e.target.dataset;
            chapters[cap].scenes[s].steps[p].choices[c].text = e.target.value;
        });
    });
    chaptersContainer.querySelectorAll(".ch-target-sel").forEach(el => {
        el.addEventListener("change", e => {
            const { cap, s, p, c } = e.target.dataset;
            chapters[cap].scenes[s].steps[p].choices[c].nextStepId = e.target.value;
        });
    });

    ataseazaDragAndDrop();
}

function ataseazaDragAndDrop() {
    let dragState = null;

    function clearDropIndicators() {
        chaptersContainer.querySelectorAll(".drop-target-above, .drop-target-below").forEach(el => {
            el.classList.remove("drop-target-above", "drop-target-below");
        });
    }

    chaptersContainer.querySelectorAll(".step-drag-handle").forEach(handle => {
        const card = handle.closest(".step-card");
        const wrapper = card.closest(".steps-list-wrapper");

        handle.addEventListener("dragstart", (e) => {
            const cIdx = Number(card.dataset.cap);
            const sIdx = Number(card.dataset.s);
            const pIdx = Number(card.dataset.p);

            dragState = { kind: "step", cIdx, sIdx, fromIdx: pIdx };
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", `step:${cIdx}:${sIdx}:${pIdx}`);

            requestAnimationFrame(() => {
                card.classList.add("is-dragging-item");
                wrapper.classList.add("is-reordering-steps");
            });
        });

        handle.addEventListener("dragend", () => {
            card.classList.remove("is-dragging-item");
            wrapper.classList.remove("is-reordering-steps");
            clearDropIndicators();
            dragState = null;
        });
    });

    chaptersContainer.querySelectorAll(".step-card").forEach(card => {
        card.addEventListener("dragover", (e) => {
            if (!dragState || dragState.kind !== "step") return;
            const cIdx = Number(card.dataset.cap);
            const sIdx = Number(card.dataset.s);
            if (cIdx !== dragState.cIdx || sIdx !== dragState.sIdx) return;

            e.preventDefault();
            clearDropIndicators();
            const rect = card.getBoundingClientRect();
            const isTop = e.clientY < rect.top + rect.height / 2;
            card.classList.add(isTop ? "drop-target-above" : "drop-target-below");
        });

        card.addEventListener("drop", (e) => {
            if (!dragState || dragState.kind !== "step") return;
            e.preventDefault();

            const cIdx = Number(card.dataset.cap);
            const sIdx = Number(card.dataset.s);
            let toIdx = Number(card.dataset.p);
            const rect = card.getBoundingClientRect();
            const insertAfter = e.clientY >= rect.top + rect.height / 2;

            const stepsArr = chapters[cIdx].scenes[sIdx].steps;
            const [moved] = stepsArr.splice(dragState.fromIdx, 1);

            if (dragState.fromIdx < toIdx) toIdx--;
            if (insertAfter) toIdx++;
            stepsArr.splice(Math.max(0, Math.min(stepsArr.length, toIdx)), 0, moved);

            clearDropIndicators();
            dragState = null;

            randeazaToateCapitolele();
            declanseazaAutosave();
            const newWrapper = chaptersContainer.querySelectorAll(".chapter-editor-card")[cIdx]
                ?.querySelectorAll(".scene-card")[sIdx]
                ?.querySelector(".steps-list-wrapper");
            if (newWrapper) {
                newWrapper.classList.add("just-reordered");
                setTimeout(() => newWrapper.classList.remove("just-reordered"), 450);
            }
        });
    });

    chaptersContainer.querySelectorAll(".scene-drag-handle").forEach(handle => {
        const sceneCard = handle.closest(".scene-card");
        const chapterBody = sceneCard.closest(".chapter-collapsible-body");

        handle.addEventListener("dragstart", (e) => {
            const cIdx = Number(sceneCard.dataset.cap);
            const sIdx = Number(sceneCard.dataset.s);

            const savedCollapsed = chapters[cIdx].scenes.map(sc => !!sc.collapsed);
            dragState = { kind: "scene", cIdx, fromIdx: sIdx, savedCollapsed };

            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", `scene:${cIdx}:${sIdx}`);

            requestAnimationFrame(() => {
                sceneCard.classList.add("is-dragging-item");
                chapterBody.classList.add("is-reordering-scenes");
            });
        });

        handle.addEventListener("dragend", () => {
            sceneCard.classList.remove("is-dragging-item");
            chapterBody.classList.remove("is-reordering-scenes");
            clearDropIndicators();
            dragState = null;
        });
    });

    chaptersContainer.querySelectorAll(".scene-card").forEach(sceneCard => {
        sceneCard.addEventListener("dragover", (e) => {
            if (!dragState || dragState.kind !== "scene") return;
            const cIdx = Number(sceneCard.dataset.cap);
            if (cIdx !== dragState.cIdx) return;

            e.preventDefault();
            clearDropIndicators();
            const rect = sceneCard.getBoundingClientRect();
            const isTop = e.clientY < rect.top + rect.height / 2;
            sceneCard.classList.add(isTop ? "drop-target-above" : "drop-target-below");
        });

        sceneCard.addEventListener("drop", (e) => {
            if (!dragState || dragState.kind !== "scene") return;
            e.preventDefault();

            const cIdx = Number(sceneCard.dataset.cap);
            let toIdx = Number(sceneCard.dataset.s);
            const rect = sceneCard.getBoundingClientRect();
            const insertAfter = e.clientY >= rect.top + rect.height / 2;

            const scenesArr = chapters[cIdx].scenes;
            const [moved] = scenesArr.splice(dragState.fromIdx, 1);
            if (dragState.fromIdx < toIdx) toIdx--;
            if (insertAfter) toIdx++;
            scenesArr.splice(Math.max(0, Math.min(scenesArr.length, toIdx)), 0, moved);

            clearDropIndicators();
            dragState = null;

            randeazaToateCapitolele();
            declanseazaAutosave();
            const newChapterBody = chaptersContainer.querySelectorAll(".chapter-editor-card")[cIdx]
                ?.querySelector(".chapter-collapsible-body");
            if (newChapterBody) {
                newChapterBody.classList.add("just-reordered");
                setTimeout(() => newChapterBody.classList.remove("just-reordered"), 480);
            }
        });
    });
}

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

// Aplatizează structura ierarhică (chapters -> scenes) în lista plată compatibilă cu player.js și Firestore
function flattenChaptersToScenes(chaptersArray) {
    const flatScenes = [];
    const titlesMap = {};
    chaptersArray.forEach((cap) => {
        const capNum = Math.max(1, Number(cap.number) || 1);
        titlesMap[capNum] = (cap.title || "").trim() || `Глава ${capNum}`;
        (cap.scenes || []).forEach((sc) => {
            const { collapsed, ...cleanScene } = sc;
            flatScenes.push({
                ...cleanScene,
                chapter: capNum
            });
        });
    });
    return { flatScenes, titlesMap };
}

onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    currentUser = user;

    if (editStoryId) {
        if (isNewChapterMode) {
            document.getElementById("editor-page-title").innerText = "📖 Создать новую главу";
            document.getElementById("chapters-section-heading").innerText = "Создание новой главы";
            document.getElementById("save-story-btn").innerText = "🚀 Сохранить и опубликовать главу";
            ascundeSectiunileDeConfigurare();
        } else if (isDraftMode) {
            document.getElementById("editor-page-title").innerText = focusChapterParam
                ? `📝 Черновик: Глава ${focusChapterParam}`
                : "📝 Редактирование черновика";
            document.getElementById("chapters-section-heading").innerText = "Редактирование главы";
            document.getElementById("save-story-btn").innerText = "🚀 Сохранить и опубликовать главу";
            ascundeSectiunileDeConfigurare();
        } else {
            document.getElementById("editor-page-title").innerText = "✏️ Редактировать новеллу";
            document.getElementById("save-story-btn").innerText = "🚀 Сохранить и опубликовать все главы";
        }
        await incarcaPovesteExistenta(editStoryId);
    } else {
        characters = [
            { id: "char_default_1", name: "Героиня", image: "" },
            { id: "char_default_2", name: "Таинственный незнакомец", image: "" }
        ];
        backgrounds = [
            { id: "bg_default_1", name: "Ночное небо", image: "linear-gradient(180deg, #1e1b4b, #311042)" },
            { id: "bg_default_2", name: "Багровый закат", image: "linear-gradient(180deg, #450a0a, #7c2d12)" }
        ];
        chapters = [];
        randeazaListaPersonaje();
        randeazaListaFundaluri();
        randeazaToateCapitolele();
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

        const allChapterTitles = { ...(publishedData.chapterTitles || {}), ...(draftData?.chapterTitles || {}) };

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

        const normalizedScenes = mergedScenes.map((sc, idx) => {
            if (Array.isArray(sc.steps)) return { ...sc, collapsed: false };
            return {
                id: `legacy_sc_${idx}`,
                chapter: sc.chapter || 1,
                name: `Сцена ${idx + 1}`,
                backgroundId: "",
                protagonistId: "",
                collapsed: false,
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

        const groupedMap = {};
        normalizedScenes.forEach(sc => {
            const capNum = Math.max(1, Number(sc.chapter) || 1);
            if (!groupedMap[capNum]) groupedMap[capNum] = [];
            groupedMap[capNum].push(sc);
        });

        const allExistingChaptersList = Object.keys(groupedMap)
            .map(Number)
            .sort((a, b) => a - b)
            .map(capNum => ({
                number: capNum,
                title: allChapterTitles[capNum] || `Глава ${capNum}`,
                collapsed: false,
                scenes: groupedMap[capNum]
            }));

        if (isNewChapterMode) {
            hiddenExistingChapters = allExistingChaptersList;
            hiddenExistingChapterTitles = allChapterTitles;

            const maxCapExisting = allExistingChaptersList.length > 0
                ? Math.max(...allExistingChaptersList.map(c => c.number))
                : 0;
            const nextCapNumber = maxCapExisting + 1;

            chapters = [{
                number: nextCapNumber,
                title: `Глава ${nextCapNumber}`,
                collapsed: false,
                scenes: [creeazaScenaGoala(nextCapNumber, 1)]
            }];
        } else if (isDraftMode && focusChapterParam > 0) {
            hiddenExistingChapters = allExistingChaptersList.filter(c => c.number !== focusChapterParam);
            hiddenExistingChapterTitles = allChapterTitles;

            const targetCap = allExistingChaptersList.find(c => c.number === focusChapterParam);
            chapters = targetCap ? [targetCap] : [{
                number: focusChapterParam,
                title: allChapterTitles[focusChapterParam] || `Глава ${focusChapterParam}`,
                collapsed: false,
                scenes: [creeazaScenaGoala(focusChapterParam, 1)]
            }];
        } else {
            hiddenExistingChapters = [];
            hiddenExistingChapterTitles = {};
            chapters = allExistingChaptersList;
        }

        randeazaListaPersonaje();
        randeazaListaFundaluri();
        randeazaToateCapitolele();
    } catch (err) {
        console.error(err);
        alert("Ошибка загрузки: " + err.message);
    }
}

// 1. SALVARE ÎN CIORNE (FĂRĂ PUBLICARE) -> localStorage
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
        let existingDraftsMap = {};

        if (!targetStoryId) {
            const { titlesMap } = flattenChaptersToScenes(chapters);
            const newDocRef = await addDoc(collection(db, "stories"), {
                title,
                genre,
                totalChapters,
                description,
                coverImage: coverImageData,
                design,
                characters,
                backgrounds,
                chapterTitles: titlesMap,
                scenes: [],
                status: "draft",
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
            const allD = getAllUserDrafts(currentUser.uid);
            if (allD[targetStoryId] && Array.isArray(allD[targetStoryId].draftScenes)) {
                allD[targetStoryId].draftScenes.forEach(sc => {
                    const c = Math.max(1, Number(sc.chapter) || 1);
                    if (!existingDraftsMap[c]) existingDraftsMap[c] = [];
                    existingDraftsMap[c].push(sc);
                });
            }
        }

        const { flatScenes: editedFlatScenes, titlesMap: editedTitlesMap } = flattenChaptersToScenes(chapters);
        const editedChapterNums = new Set(chapters.map(c => Number(c.number) || 1));

        let preservedOtherDraftScenes = [];
        Object.keys(existingDraftsMap).forEach(capKey => {
            const capNum = Number(capKey);
            if (!editedChapterNums.has(capNum)) {
                preservedOtherDraftScenes = preservedOtherDraftScenes.concat(existingDraftsMap[capNum]);
            }
        });

        const publishedJsonByChapter = {};
        publishedScenes.forEach(sc => {
            const cap = Math.max(1, Number(sc.chapter) || 1);
            if (!publishedJsonByChapter[cap]) publishedJsonByChapter[cap] = [];
            publishedJsonByChapter[cap].push(sc);
        });

        const currentByChapter = {};
        editedFlatScenes.forEach(sc => {
            const cap = Math.max(1, Number(sc.chapter) || 1);
            if (!currentByChapter[cap]) currentByChapter[cap] = [];
            currentByChapter[cap].push(sc);
        });

        let newlyDraftedScenes = [];
        Object.keys(currentByChapter).forEach(capKey => {
            const cap = Number(capKey);
            const isIdenticalToPublished =
                publishedJsonByChapter[cap] &&
                JSON.stringify(publishedJsonByChapter[cap]) === JSON.stringify(currentByChapter[cap]);

            if (!isIdenticalToPublished) {
                newlyDraftedScenes = newlyDraftedScenes.concat(currentByChapter[cap]);
            }
        });

        if (newlyDraftedScenes.length === 0 && editedFlatScenes.length > 0) {
            newlyDraftedScenes = [...editedFlatScenes];
        }

        const finalDraftScenes = [...preservedOtherDraftScenes, ...newlyDraftedScenes];
        const mergedTitles = { ...hiddenExistingChapterTitles, ...editedTitlesMap };

        const allDrafts = getAllUserDrafts(currentUser.uid);
        allDrafts[targetStoryId] = {
            title,
            genre,
            totalChapters: Math.max(totalChapters, ...Object.keys(mergedTitles).map(Number), 1),
            description,
            coverImage: coverImageData,
            design,
            characters,
            backgrounds,
            chapterTitles: mergedTitles,
            draftScenes: finalDraftScenes,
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

// 2. SALVARE ȘI PUBLICARE -> Firestore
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

    const allChaptersToPublish = [...hiddenExistingChapters, ...chapters].sort(
        (a, b) => (Number(a.number) || 1) - (Number(b.number) || 1)
    );
    const { flatScenes, titlesMap } = flattenChaptersToScenes(allChaptersToPublish);
    const finalTitlesMap = { ...hiddenExistingChapterTitles, ...titlesMap };

    const maxSceneChapter = flatScenes.length > 0 ? Math.max(...flatScenes.map(s => Number(s.chapter) || 1)) : 1;

    const storyPayload = {
        title,
        genre,
        totalChapters: Math.max(totalChapters, maxSceneChapter),
        description,
        coverImage: coverImageData,
        design,
        characters,
        backgrounds,
        chapterTitles: finalTitlesMap,
        scenes: flatScenes,
        status: "published",
        authorId: currentUser.uid,
        authorName: currentUser.displayName || currentUser.email.split("@")[0]
    };

    try {
        if (editStoryId) {
            await updateDoc(doc(db, "stories", editStoryId), {
                ...storyPayload,
                updatedAt: serverTimestamp()
            });

            const publishedNowNums = new Set(chapters.map(c => Number(c.number) || 1));
            const allDrafts = getAllUserDrafts(currentUser.uid);
            if (allDrafts[editStoryId] && Array.isArray(allDrafts[editStoryId].draftScenes)) {
                allDrafts[editStoryId].draftScenes = allDrafts[editStoryId].draftScenes.filter(
                    sc => !publishedNowNums.has(Math.max(1, Number(sc.chapter) || 1))
                );
                if (allDrafts[editStoryId].draftScenes.length === 0) {
                    delete allDrafts[editStoryId];
                }
                saveAllUserDrafts(currentUser.uid, allDrafts);
            }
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

// ==========================================
// 👁 ПРЕДПРОСМОТР ГЛАВЫ ИЗ РЕДАКТОРА
// ==========================================
function setupPreviewButton() {
    const previewBtn = document.getElementById("preview-chapter-btn");
    if (!previewBtn) return;

    previewBtn.addEventListener("click", () => {
        const title = document.getElementById("story-title").value.trim() || "Предпросмотр новеллы";
        const genre = document.getElementById("story-genre").value;
        const description = document.getElementById("story-desc").value.trim();

        const { flatScenes, titlesMap } = flattenChaptersToScenes(chapters);

        if (flatScenes.length === 0) {
            alert("Добавьте хотя бы одну главу и сцену, чтобы открыть предпросмотр.");
            return;
        }

        const previewPayload = {
            id: editStoryId || "live_preview",
            title,
            genre,
            description,
            coverImage: coverImageData,
            design,
            characters,
            backgrounds,
            chapterTitles: titlesMap,
            scenes: flatScenes,
            totalChapters: Math.max(1, ...Object.keys(titlesMap).map(Number)),
            authorName: currentUser?.displayName || currentUser?.email?.split("@")[0] || "Автор"
        };

        try {
            localStorage.setItem("fanry_live_preview", JSON.stringify(previewPayload));
            window.open("player.html?preview=editor", "_blank");
        } catch (err) {
            console.error(err);
            alert("Не удалось открыть предпросмотр (возможно, изображения слишком большие): " + err.message);
        }
    });
}

setupPreviewButton();

// ==========================================
// 💾 АВТОСОХРАНЕНИЕ В ЧЕРНОВИК
// ==========================================
let autoSaveTimer = null;

function salveazaAutomatInCiorna() {
    if (!currentUser) return;

    const draftStoryId = editStoryId || "unsaved_new_story";
    const { flatScenes, titlesMap } = flattenChaptersToScenes(chapters);
    const title = document.getElementById("story-title")?.value.trim() || "Без названия";
    const genre = document.getElementById("story-genre")?.value || "Romantism";
    const description = document.getElementById("story-desc")?.value.trim() || "";

    const storageKey = `fanry_drafts_${currentUser.uid}`;
    let allDrafts = {};
    try {
        allDrafts = JSON.parse(localStorage.getItem(storageKey) || "{}");
    } catch {
        allDrafts = {};
    }

    allDrafts[draftStoryId] = {
        ...(allDrafts[draftStoryId] || {}),
        id: draftStoryId,
        title,
        genre,
        description,
        coverImage: coverImageData,
        design,
        characters,
        backgrounds,
        chapterTitles: titlesMap,
        draftScenes: flatScenes,
        totalChapters: Math.max(1, ...Object.keys(titlesMap).map(Number)),
        updatedAt: Date.now()
    };

    try {
        localStorage.setItem(storageKey, JSON.stringify(allDrafts));
    } catch (err) {
        console.warn("Autosave warning (возможно, превышен лимит памяти):", err);
    }
}

function declanseazaAutosave() {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
        salveazaAutomatInCiorna();
    }, 1500);
}

const editorFormEl = document.getElementById("story-form") || document.body;
editorFormEl.addEventListener("input", declanseazaAutosave);
editorFormEl.addEventListener("change", declanseazaAutosave);