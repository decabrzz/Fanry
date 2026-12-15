import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { collection, addDoc, doc, getDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const params = new URLSearchParams(window.location.search);
const editStoryId = params.get("id");

const charactersListEl = document.getElementById("characters-list");
const backgroundsListEl = document.getElementById("backgrounds-list");
const scenesContainer = document.getElementById("scenes-container");

const addCharBtn = document.getElementById("add-char-btn");
const addBgBtn = document.getElementById("add-bg-btn");
const addSceneBtn = document.getElementById("add-scene-btn");
const saveStoryBtn = document.getElementById("save-story-btn");
const statusMsg = document.getElementById("editor-status");
const pageTitle = document.getElementById("editor-page-title");

// Elemente Panou Setări Design
const toggleSettingsBtn = document.getElementById("toggle-settings-btn");
const settingsPanel = document.getElementById("novel-settings-panel");
const resetDesignBtn = document.getElementById("reset-design-btn");
const shapeSelect = document.getElementById("design-shape");
const boxColorInp = document.getElementById("design-box-color");
const textColorInp = document.getElementById("design-text-color");
const badgeColorInp = document.getElementById("design-badge-color");
const opacityInp = document.getElementById("design-opacity");
const opacityLabel = document.getElementById("opacity-val-label");

const previewBox = document.getElementById("live-preview-box");
const previewBadge = document.getElementById("live-preview-badge");
const previewText = document.getElementById("live-preview-text");

// Setări implicite (stil pergament deschis + etichetă închisă, ca în Romance Club)
const DEFAULT_DESIGN = {
    shape: "parchment",
    boxColor: "#d6d6dc",
    textColor: "#181820",
    badgeColor: "#1e222d",
    opacity: 95
};

let designSettings = { ...DEFAULT_DESIGN };
let charactersData = [];
let backgroundsData = [];
let scenesData = [];

// ==========================================
// 0. LOGICA PANOU SETĂRI DESIGN & PREVIEW
// ==========================================
toggleSettingsBtn.addEventListener("click", () => {
    settingsPanel.classList.toggle("settings-panel-hidden");
    toggleSettingsBtn.classList.toggle("active");
});

function hexToRgba(hex, opacityPercent) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacityPercent / 100})`;
}

function aplicaDesignPePreview() {
    opacityLabel.innerText = `${designSettings.opacity}%`;
    previewBox.style.backgroundColor = hexToRgba(designSettings.boxColor, designSettings.opacity);
    previewText.style.color = designSettings.textColor;
    previewBadge.style.backgroundColor = designSettings.badgeColor;

    previewBox.classList.remove("shape-parchment", "shape-rounded", "shape-pill");
    previewBox.classList.add(`shape-${designSettings.shape}`);
}

function sincronizeazaControaleDesign() {
    shapeSelect.value = designSettings.shape;
    boxColorInp.value = designSettings.boxColor;
    textColorInp.value = designSettings.textColor;
    badgeColorInp.value = designSettings.badgeColor;
    opacityInp.value = designSettings.opacity;
    aplicaDesignPePreview();
}

shapeSelect.addEventListener("change", (e) => {
    designSettings.shape = e.target.value;
    aplicaDesignPePreview();
});
boxColorInp.addEventListener("input", (e) => {
    designSettings.boxColor = e.target.value;
    aplicaDesignPePreview();
});
textColorInp.addEventListener("input", (e) => {
    designSettings.textColor = e.target.value;
    aplicaDesignPePreview();
});
badgeColorInp.addEventListener("input", (e) => {
    designSettings.badgeColor = e.target.value;
    aplicaDesignPePreview();
});
opacityInp.addEventListener("input", (e) => {
    designSettings.opacity = Number(e.target.value);
    aplicaDesignPePreview();
});

resetDesignBtn.addEventListener("click", () => {
    designSettings = { ...DEFAULT_DESIGN };
    sincronizeazaControaleDesign();
});

sincronizeazaControaleDesign();

// ==========================================
// UTILITAR IMAGINI LOCALE
// ==========================================
function proceseazaImagineLocala(file, maxWidth = 700) {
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
                const estePng = file.type === "image/png";
                resolve(canvas.toDataURL(estePng ? "image/png" : "image/jpeg", 0.8));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

onAuthStateChanged(auth, async (user) => {
    if (!user) return;

    if (editStoryId) {
        pageTitle.innerText = "✏️ Editează Nuvela";
        saveStoryBtn.innerText = "💾 Actualizează Nuvela";
        await incarcaPovestePentruEditare(editStoryId, user.uid);
    } else {
        adaugaPersonaj("Protagonistă", "");
        adaugaFundal("Locația 1 (Noapte)", "linear-gradient(180deg, #0f2027, #203a43, #2c5364)");
        adaugaScena();
        randeazaTot();
    }
});

async function incarcaPovestePentruEditare(storyId, currentUid) {
    try {
        const docSnap = await getDoc(doc(db, "stories", storyId));
        if (!docSnap.exists()) {
            alert("Povestea nu a fost găsită!");
            window.location.href = "dashboard.html";
            return;
        }

        const data = docSnap.data();
        if (data.authorId !== currentUid) {
            alert("Nu ai permisiunea să editezi această poveste!");
            window.location.href = "dashboard.html";
            return;
        }

        document.getElementById("story-title").value = data.title || "";
        document.getElementById("story-genre").value = data.genre || "Romantism";
        document.getElementById("story-desc").value = data.description || "";

        if (data.design) {
            designSettings = { ...DEFAULT_DESIGN, ...data.design };
            sincronizeazaControaleDesign();
        }

        charactersData = Array.isArray(data.characters) ? data.characters : [];
        backgroundsData = Array.isArray(data.backgrounds) ? data.backgrounds : [];

        if (backgroundsData.length === 0) {
            adaugaFundal("Locația 1", "linear-gradient(180deg, #1a1a2e, #16213e)");
        }

        if (Array.isArray(data.scenes) && data.scenes.length > 0) {
            scenesData = data.scenes.map((sc, sIdx) => {
                if (Array.isArray(sc.steps)) {
                    return {
                        ...sc,
                        protagonistId: sc.protagonistId || (charactersData[0]?.id || "")
                    };
                }

                // Conversie format vechi
                const stepsConvertiti = [];
                const esteNarator = !sc.speaker || sc.speaker.toLowerCase() === "narator";
                let charIdGasit = "";

                if (!esteNarator) {
                    let pers = charactersData.find(c => c.name.toLowerCase() === sc.speaker.toLowerCase());
                    if (!pers) {
                        pers = {
                            id: "char_" + Date.now() + "_" + sIdx,
                            name: sc.speaker,
                            image: ""
                        };
                        charactersData.push(pers);
                    }
                    charIdGasit = pers.id;
                }

                stepsConvertiti.push({
                    id: `pas_${sIdx + 1}_1`,
                    type: esteNarator ? "narrator" : "dialog",
                    characterId: charIdGasit,
                    text: sc.text || "",
                    nextStepId: "",
                    choices: []
                });

                if (Array.isArray(sc.choices) && sc.choices.length > 0) {
                    stepsConvertiti.push({
                        id: `pas_${sIdx + 1}_2`,
                        type: "choice",
                        characterId: "",
                        text: "Ce alegi să faci?",
                        nextStepId: "",
                        choices: sc.choices.map(c => ({
                            text: typeof c === "string" ? c : (c.text || ""),
                            nextStepId: ""
                        }))
                    });
                }

                return {
                    id: sc.id || `scena_${sIdx + 1}`,
                    name: sc.name || `Scena ${sIdx + 1}`,
                    backgroundId: sc.backgroundId || backgroundsData[0].id,
                    protagonistId: charactersData[0]?.id || "",
                    steps: stepsConvertiti
                };
            });
        } else {
            scenesData = [];
            adaugaScena();
        }

        if (charactersData.length === 0) {
            adaugaPersonaj("Protagonistă", "");
        }

        randeazaTot();
    } catch (err) {
        console.error(err);
        statusMsg.innerText = "Eroare la încărcare: " + err.message;
    }
}

function randeazaTot() {
    randeazaPersonaje();
    randeazaFundaluri();
    randeazaToateScenele();
}

// ==========================================
// 1. GESTIONARE PERSONAJE
// ==========================================
addCharBtn.addEventListener("click", () => {
    adaugaPersonaj(`Personaj ${charactersData.length + 1}`, "");
    randeazaTot();
});

function adaugaPersonaj(name = "", image = "") {
    charactersData.push({
        id: "char_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        name,
        image
    });
}

function randeazaPersonaje() {
    charactersListEl.innerHTML = "";

    charactersData.forEach((char, idx) => {
        const item = document.createElement("div");
        item.className = "asset-card";
        item.innerHTML = `
            <div class="asset-preview">
                ${char.image ? `<img src="${char.image}" alt="${char.name}">` : `<span>👤</span>`}
            </div>
            <div class="asset-fields">
                <input type="text" class="char-name-inp" value="${char.name}" placeholder="Nume personaj (ex: Lada)">
                <div class="asset-upload-row">
                    <input type="text" class="char-url-inp" value="${char.image.startsWith('data:') ? '' : char.image}" placeholder="Link poză (URL)...">
                    <label class="btn-upload-mini" title="Încarcă poză din dispozitiv">
                        📁 Poză
                        <input type="file" accept="image/*" class="char-file-inp" hidden>
                    </label>
                </div>
            </div>
            <button type="button" class="btn-del-asset" title="Șterge personajul">✕</button>
        `;

        item.querySelector(".char-name-inp").addEventListener("input", (e) => {
            char.name = e.target.value;
            actualizeazaSelecturiPersonajeSiFundaluri();
        });

        item.querySelector(".char-url-inp").addEventListener("input", (e) => {
            char.image = e.target.value.trim();
            const prev = item.querySelector(".asset-preview");
            prev.innerHTML = char.image ? `<img src="${char.image}">` : `<span>👤</span>`;
        });

        item.querySelector(".char-file-inp").addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            char.image = await proceseazaImagineLocala(file, 500);
            randeazaPersonaje();
        });

        item.querySelector(".btn-del-asset").addEventListener("click", () => {
            charactersData.splice(idx, 1);
            randeazaTot();
        });

        charactersListEl.appendChild(item);
    });
}

// ==========================================
// 2. GESTIONARE LOCAȚII (FUNDALURI)
// ==========================================
addBgBtn.addEventListener("click", () => {
    adaugaFundal(`Locația ${backgroundsData.length + 1}`, "linear-gradient(180deg, #2b1055, #4a1c6b)");
    randeazaTot();
});

function adaugaFundal(name = "", image = "") {
    backgroundsData.push({
        id: "bg_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        name,
        image
    });
}

function randeazaFundaluri() {
    backgroundsListEl.innerHTML = "";

    backgroundsData.forEach((bg, idx) => {
        const esteGradient = bg.image.startsWith("linear-gradient");
        const previewStyle = esteGradient
            ? `background: ${bg.image};`
            : bg.image
            ? `background-image: url('${bg.image}'); background-size: cover; background-position: center;`
            : "";

        const item = document.createElement("div");
        item.className = "asset-card";
        item.innerHTML = `
            <div class="asset-preview" style="${previewStyle}">
                ${!bg.image ? `<span>🏞️</span>` : ""}
            </div>
            <div class="asset-fields">
                <input type="text" class="bg-name-inp" value="${bg.name}" placeholder="Nume locație (ex: Pădurea)">
                <div class="asset-upload-row">
                    <input type="text" class="bg-url-inp" value="${bg.image.startsWith('data:') || esteGradient ? '' : bg.image}" placeholder="Link fundal (URL)...">
                    <label class="btn-upload-mini" title="Încarcă poză de fundal">
                        📁 Poză
                        <input type="file" accept="image/*" class="bg-file-inp" hidden>
                    </label>
                </div>
            </div>
            <button type="button" class="btn-del-asset" title="Șterge locația">✕</button>
        `;

        item.querySelector(".bg-name-inp").addEventListener("input", (e) => {
            bg.name = e.target.value;
            actualizeazaSelecturiPersonajeSiFundaluri();
        });

        item.querySelector(".bg-url-inp").addEventListener("input", (e) => {
            bg.image = e.target.value.trim();
            randeazaFundaluri();
        });

        item.querySelector(".bg-file-inp").addEventListener("change", async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            bg.image = await proceseazaImagineLocala(file, 800);
            randeazaFundaluri();
        });

        item.querySelector(".btn-del-asset").addEventListener("click", () => {
            backgroundsData.splice(idx, 1);
            randeazaTot();
        });

        backgroundsListEl.appendChild(item);
    });
}

function actualizeazaSelecturiPersonajeSiFundaluri() {
    document.querySelectorAll(".scene-bg-select").forEach(sel => {
        const valCurenta = sel.value;
        sel.innerHTML = buildBackgroundOptionsHTML(valCurenta);
    });
    document.querySelectorAll(".scene-protagonist-select").forEach(sel => {
        const valCurenta = sel.value;
        sel.innerHTML = buildProtagonistOptionsHTML(valCurenta);
    });
    document.querySelectorAll(".step-char-select").forEach(sel => {
        const valCurenta = sel.value;
        sel.innerHTML = buildCharacterOptionsHTML(valCurenta);
    });
}

function buildBackgroundOptionsHTML(selectedId) {
    if (backgroundsData.length === 0) {
        return `<option value="">-- Adaugă mai întâi o locație --</option>`;
    }
    return backgroundsData
        .map(bg => `<option value="${bg.id}" ${bg.id === selectedId ? "selected" : ""}>🏞️ ${bg.name || "Locație fără nume"}</option>`)
        .join("");
}

function buildProtagonistOptionsHTML(selectedId) {
    let html = `<option value="">-- Niciun protagonist (toți în dreapta) --</option>`;
    charactersData.forEach(ch => {
        html += `<option value="${ch.id}" ${ch.id === selectedId ? "selected" : ""}>⭐ ${ch.name || "Personaj fără nume"} (Stânga)</option>`;
    });
    return html;
}

function buildCharacterOptionsHTML(selectedId) {
    if (charactersData.length === 0) {
        return `<option value="">-- Adaugă mai întâi un personaj --</option>`;
    }
    return charactersData
        .map(ch => `<option value="${ch.id}" ${ch.id === selectedId ? "selected" : ""}>👤 ${ch.name || "Personaj fără nume"}</option>`)
        .join("");
}

// ==========================================
// 3. GESTIONARE SCENE ȘI RAMIFICAȚII
// ==========================================
addSceneBtn.addEventListener("click", () => {
    adaugaScena();
    randeazaToateScenele();
});

function adaugaScena() {
    const scNum = scenesData.length + 1;
    scenesData.push({
        id: "sc_" + Date.now() + "_" + scNum,
        name: `Scena ${scNum}`,
        backgroundId: backgroundsData[0]?.id || "",
        protagonistId: charactersData[0]?.id || "",
        steps: [
            {
                id: "pas_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
                type: "narrator",
                characterId: "",
                text: "",
                nextStepId: "",
                choices: []
            }
        ]
    });
}

function obtineToateDestinatiile() {
    const lista = [];
    scenesData.forEach((sc, sIdx) => {
        sc.steps.forEach((st, pIdx) => {
            const preview = st.text ? st.text.substring(0, 26) + "..." : "(fără text încă)";
            let etichetaTip = "Narator";
            if (st.type === "choice") etichetaTip = "Alegere";
            if (st.type === "dialog") {
                const pers = charactersData.find(c => c.id === st.characterId);
                etichetaTip = pers ? pers.name : "Dialog";
            }
            lista.push({
                id: st.id,
                label: `[Scena ${sIdx + 1} • Pas ${pIdx + 1}] ${etichetaTip}: ${preview}`
            });
        });
    });
    return lista;
}

function randeazaToateScenele() {
    scenesContainer.innerHTML = "";
    const destinatii = obtineToateDestinatiile();

    scenesData.forEach((scena, sIndex) => {
        if (!scena.backgroundId && backgroundsData.length > 0) {
            scena.backgroundId = backgroundsData[0].id;
        }

        const sceneEl = document.createElement("div");
        sceneEl.className = "scene-builder-box";

        sceneEl.innerHTML = `
            <div class="scene-builder-header">
                <div style="display: flex; align-items: center; gap: 10px; flex: 1;">
                    <span class="scene-badge">SCENA ${sIndex + 1}</span>
                    <input type="text" class="scene-name-input" value="${scena.name}" placeholder="Nume scenă">
                </div>
                ${scenesData.length > 1 ? `<button type="button" class="btn-remove-scene">🗑️ Șterge Scena</button>` : ""}
            </div>

            <!-- Configurare Scenă: Locația + Protagonistul (Stânga vs Dreapta) -->
            <div class="scene-bg-bar grid-2-cols">
                <div class="input-group" style="margin-bottom: 0;">
                    <label>🏞️ Locația (Fundalul scenei)</label>
                    <select class="custom-select scene-bg-select">
                        ${buildBackgroundOptionsHTML(scena.backgroundId)}
                    </select>
                </div>

                <div class="input-group" style="margin-bottom: 0;">
                    <label>⭐ Protagonistul scenei (apare în STÂNGA)</label>
                    <select class="custom-select scene-protagonist-select">
                        ${buildProtagonistOptionsHTML(scena.protagonistId)}
                    </select>
                </div>
            </div>

            <!-- Pașii din interiorul scenei -->
            <div class="steps-wrapper"></div>

            <!-- Toolbar adăugare pași -->
            <div class="add-step-toolbar">
                <span>Adaugă în scenă:</span>
                <button type="button" class="btn-step-type" data-type="narrator">+ 📖 Text Narator</button>
                <button type="button" class="btn-step-type" data-type="dialog">+ 💬 Dialog Personaj</button>
                <button type="button" class="btn-step-type" data-type="choice">+ 🔀 Alegere Protagonist</button>
            </div>
        `;

        sceneEl.querySelector(".scene-name-input").addEventListener("input", (e) => {
            scena.name = e.target.value;
        });

        sceneEl.querySelector(".scene-bg-select").addEventListener("change", (e) => {
            scena.backgroundId = e.target.value;
        });

        sceneEl.querySelector(".scene-protagonist-select").addEventListener("change", (e) => {
            scena.protagonistId = e.target.value;
        });

        const delSceneBtn = sceneEl.querySelector(".btn-remove-scene");
        if (delSceneBtn) {
            delSceneBtn.addEventListener("click", () => {
                scenesData.splice(sIndex, 1);
                randeazaToateScenele();
            });
        }

        sceneEl.querySelectorAll(".btn-step-type").forEach(btn => {
            btn.addEventListener("click", () => {
                const tip = btn.dataset.type;
                scena.steps.push({
                    id: "pas_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
                    type: tip,
                    characterId: tip === "dialog" ? (charactersData[0]?.id || "") : "",
                    text: "",
                    nextStepId: "",
                    choices: tip === "choice" ? [
                        { text: "Varianta 1", nextStepId: "" },
                        { text: "Varianta 2", nextStepId: "" }
                    ] : []
                });
                randeazaToateScenele();
            });
        });

        const stepsWrapper = sceneEl.querySelector(".steps-wrapper");

        scena.steps.forEach((pas, pIndex) => {
            const stepEl = document.createElement("div");
            stepEl.className = `step-item step-type-${pas.type}`;

            const titluTip = pas.type === "narrator"
                ? "📖 Narator (fără personaj)"
                : pas.type === "dialog"
                ? "💬 Dialog Personaj"
                : "🔀 Alegere Protagonist (Ramificație)";

            const buildNextOptionsHTML = (selectedId) => {
                let html = `<option value="">➡️ Continuă normal la pasul următor</option>`;
                html += `<option value="END" ${selectedId === "END" ? "selected" : ""}>🏁 Sfârșitul Capitolului</option>`;
                destinatii.forEach(d => {
                    if (d.id !== pas.id) {
                        html += `<option value="${d.id}" ${selectedId === d.id ? "selected" : ""}>↪️ Sari la: ${d.label}</option>`;
                    }
                });
                return html;
            };

            let corpHTML = "";

            if (pas.type === "narrator") {
                corpHTML = `
                    <div class="input-group">
                        <label>Textul naratorului</label>
                        <textarea rows="2" class="custom-textarea step-text" placeholder="Ex: Liniștea se așternu peste întreaga sală...">${pas.text}</textarea>
                    </div>
                    <div class="input-group" style="margin-bottom: 0;">
                        <label>Următorul pas după acest text:</label>
                        <select class="custom-select step-next-select">${buildNextOptionsHTML(pas.nextStepId)}</select>
                    </div>
                `;
            } else if (pas.type === "dialog") {
                if (!pas.characterId && charactersData.length > 0) {
                    pas.characterId = charactersData[0].id;
                }
                corpHTML = `
                    <div class="input-group">
                        <label>Cine vorbește?</label>
                        <select class="custom-select step-char-select">
                            ${buildCharacterOptionsHTML(pas.characterId)}
                        </select>
                    </div>
                    <div class="input-group">
                        <label>Replica personajului</label>
                        <textarea rows="2" class="custom-textarea step-text" placeholder="Ce spune personajul?">${pas.text}</textarea>
                    </div>
                    <div class="input-group" style="margin-bottom: 0;">
                        <label>Următorul pas după această replică:</label>
                        <select class="custom-select step-next-select">${buildNextOptionsHTML(pas.nextStepId)}</select>
                    </div>
                `;
            } else if (pas.type === "choice") {
                corpHTML = `
                    <div class="input-group">
                        <label>Întrebarea / Situația deciziei</label>
                        <input type="text" class="step-text" value="${pas.text}" placeholder="Ex: Ce alegi să îi răspunzi?">
                    </div>
                    <div class="choices-builder-list">
                        <label style="display:block; font-size:0.85rem; color:#d1d5db; margin-bottom:6px;">Variantele de răspuns și ramura pe care merge fiecare:</label>
                        ${pas.choices.map((ch, cIdx) => `
                            <div class="choice-branch-row">
                                <input type="text" class="choice-text-input" data-cidx="${cIdx}" value="${ch.text}" placeholder="Varianta ${cIdx + 1}">
                                <select class="custom-select choice-target-select" data-cidx="${cIdx}">
                                    ${buildNextOptionsHTML(ch.nextStepId)}
                                </select>
                                ${pas.choices.length > 2 ? `<button type="button" class="btn-del-choice" data-cidx="${cIdx}">✕</button>` : ""}
                            </div>
                        `).join("")}
                        <button type="button" class="btn-add-choice">+ Adaugă încă o variantă</button>
                    </div>
                `;
            }

            stepEl.innerHTML = `
                <div class="step-item-header">
                    <span><strong>Pasul ${pIndex + 1}</strong> — ${titluTip}</span>
                    ${scena.steps.length > 1 ? `<button type="button" class="btn-remove-step">Șterge pasul</button>` : ""}
                </div>
                ${corpHTML}
            `;

            const textInput = stepEl.querySelector(".step-text");
            if (textInput) {
                textInput.addEventListener("input", (e) => {
                    pas.text = e.target.value;
                });
            }

            const charSelect = stepEl.querySelector(".step-char-select");
            if (charSelect) {
                charSelect.addEventListener("change", (e) => {
                    pas.characterId = e.target.value;
                });
            }

            const nextSelect = stepEl.querySelector(".step-next-select");
            if (nextSelect) {
                nextSelect.addEventListener("change", (e) => {
                    pas.nextStepId = e.target.value;
                });
            }

            if (pas.type === "choice") {
                stepEl.querySelectorAll(".choice-text-input").forEach(inp => {
                    inp.addEventListener("input", (e) => {
                        pas.choices[e.target.dataset.cidx].text = e.target.value;
                    });
                });

                stepEl.querySelectorAll(".choice-target-select").forEach(sel => {
                    sel.addEventListener("change", (e) => {
                        pas.choices[e.target.dataset.cidx].nextStepId = e.target.value;
                    });
                });

                stepEl.querySelectorAll(".btn-del-choice").forEach(btn => {
                    btn.addEventListener("click", (e) => {
                        pas.choices.splice(e.target.dataset.cidx, 1);
                        randeazaToateScenele();
                    });
                });

                stepEl.querySelector(".btn-add-choice").addEventListener("click", () => {
                    pas.choices.push({ text: `Varianta ${pas.choices.length + 1}`, nextStepId: "" });
                    randeazaToateScenele();
                });
            }

            const delStepBtn = stepEl.querySelector(".btn-remove-step");
            if (delStepBtn) {
                delStepBtn.addEventListener("click", () => {
                    scena.steps.splice(pIndex, 1);
                    randeazaToateScenele();
                });
            }

            stepsWrapper.appendChild(stepEl);
        });

        scenesContainer.appendChild(sceneEl);
    });
}

// ==========================================
// 4. SALVARE ÎN FIRESTORE
// ==========================================
saveStoryBtn.addEventListener("click", async () => {
    statusMsg.style.color = "#f87171";
    statusMsg.innerText = "";

    const user = auth.currentUser;
    if (!user) {
        statusMsg.innerText = "Trebuie să fii logat pentru a salva.";
        return;
    }

    const title = document.getElementById("story-title").value.trim();
    const genre = document.getElementById("story-genre").value;
    const description = document.getElementById("story-desc").value.trim();

    if (!title) {
        statusMsg.innerText = "Introdu un titlu pentru poveste!";
        return;
    }

    const areContinut = scenesData.some(sc => sc.steps.some(st => st.text.trim().length > 0));
    if (!areContinut) {
        statusMsg.innerText = "Scrie textul în cel puțin un pas înainte de a salva!";
        return;
    }

    saveStoryBtn.disabled = true;
    saveStoryBtn.innerText = "Se salvează în baza de date...";

    try {
        const payload = {
            title,
            genre,
            description: description || "Fără descriere.",
            design: designSettings,
            characters: charactersData,
            backgrounds: backgroundsData,
            scenes: scenesData,
            updatedAt: serverTimestamp()
        };

        if (editStoryId) {
            await updateDoc(doc(db, "stories", editStoryId), payload);
        } else {
            payload.authorId = user.uid;
            payload.authorName = user.displayName || user.email.split("@")[0];
            payload.createdAt = serverTimestamp();
            await addDoc(collection(db, "stories"), payload);
        }

        statusMsg.style.color = "#34d399";
        statusMsg.innerText = editStoryId ? "Modificările au fost salvate!" : "Nuvela a fost publicată!";
        setTimeout(() => {
            window.location.href = "dashboard.html";
        }, 900);
    } catch (err) {
        console.error(err);
        statusMsg.innerText = "Eroare la salvare: " + err.message;
        saveStoryBtn.disabled = false;
        saveStoryBtn.innerText = editStoryId ? "💾 Actualizează Nuvela" : "💾 Salvează Nuvela";
    }
});