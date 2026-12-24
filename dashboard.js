import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, updateProfile } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { collection, getDocs, deleteDoc, doc, getDoc, setDoc, updateDoc, where, orderBy, query, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const profileAvatarImg = document.getElementById("profile-avatar-img");
const profileNicknameEl = document.getElementById("profile-nickname");
const profileEmailEl = document.getElementById("profile-email");
const profileBioEl = document.getElementById("profile-bio");
const welcomeTextEl = document.getElementById("welcome-text");

const editProfileModal = document.getElementById("edit-profile-modal");
const openEditProfileBtn = document.getElementById("open-edit-profile-btn");
const closeEditProfileBtn = document.getElementById("close-edit-profile-btn");
const modalAvatarPreview = document.getElementById("modal-avatar-preview");
const modalAvatarFile = document.getElementById("modal-avatar-file");
const modalAvatarUrl = document.getElementById("modal-avatar-url");
const modalNicknameInput = document.getElementById("modal-nickname-input");
const modalBioInput = document.getElementById("modal-bio-input");
const saveProfileBtn = document.getElementById("save-profile-btn");
const profileSaveStatus = document.getElementById("profile-save-status");

const newChapterModal = document.getElementById("new-chapter-modal");
const openNewChapterModalBtn = document.getElementById("open-new-chapter-modal-btn");
const closeNewChapterModalBtn = document.getElementById("close-new-chapter-modal");
const newChapterNovelsList = document.getElementById("new-chapter-novels-list");

let currentUserObj = null;
let myStoriesListCache = [];
let currentProfileData = {
    nickname: "",
    photoURL: "",
    bio: ""
};
let tempModalPhoto = "";

function traduceGen(genRaw) {
    const map = {
        "Romantism": "Романтика",
        "Fantasy": "Фэнтези",
        "Mister / Thriller": "Мистика / Триллер",
        "Dramă": "Драма"
    };
    return map[genRaw] || genRaw || "Драма";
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

function proceseazaAvatarLocal(file, maxWidth = 300) {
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
                resolve(canvas.toDataURL("image/jpeg", 0.85));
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
    currentUserObj = user;
    await incarcaProfilCreator(user);
    await incarcaDashboard(user);
});

async function incarcaProfilCreator(user) {
    const defaultName = user.displayName || user.email.split("@")[0];
    const defaultPhoto = user.photoURL || `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(defaultName)}`;

    try {
        const userDocRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userDocRef);

        if (userSnap.exists()) {
            const data = userSnap.data();
            currentProfileData = {
                nickname: data.nickname || defaultName,
                photoURL: data.photoURL || defaultPhoto,
                bio: data.bio || ""
            };
        } else {
            currentProfileData = {
                nickname: defaultName,
                photoURL: defaultPhoto,
                bio: ""
            };
            await setDoc(userDocRef, {
                ...currentProfileData,
                email: user.email
            });
        }
    } catch (err) {
        console.error("Ошибка загрузки профиля:", err);
        currentProfileData = {
            nickname: defaultName,
            photoURL: defaultPhoto,
            bio: ""
        };
    }

    afiseazaProfilPePagina();
}

function afiseazaProfilPePagina() {
    profileAvatarImg.src = currentProfileData.photoURL;
    profileNicknameEl.innerText = currentProfileData.nickname;
    profileEmailEl.innerText = currentUserObj?.email || "";
    welcomeTextEl.innerText = `Привет, ${currentProfileData.nickname}!`;

    if (currentProfileData.bio && currentProfileData.bio.trim().length > 0) {
        profileBioEl.innerText = currentProfileData.bio;
        profileBioEl.style.display = "block";
    } else {
        profileBioEl.innerText = "";
        profileBioEl.style.display = "none";
    }
}

// Modal "+ Создать новую главу"
if (openNewChapterModalBtn) {
    openNewChapterModalBtn.addEventListener("click", async () => {
        if (!currentUserObj) return;

        // Dacă lista încă nu s-a încărcat complet, o încărcăm acum
        if (myStoriesListCache.length === 0) {
            openNewChapterModalBtn.disabled = true;
            openNewChapterModalBtn.innerText = "Загрузка...";
            await incarcaDashboard(currentUserObj);
            openNewChapterModalBtn.disabled = false;
            openNewChapterModalBtn.innerText = "+ Создать новую главу";
        }

        if (myStoriesListCache.length === 0) {
            alert("Сначала создайте хотя бы одну новеллу с помощью кнопки «+ Создать новую историю»!");
            return;
        }

        newChapterNovelsList.innerHTML = myStoriesListCache.map(st => `
            <a href="editor.html?id=${st.id}&newChapter=1" class="draft-chapter-row" style="text-decoration: none; color: inherit;">
                <div class="draft-chapter-info">
                    <strong>${st.title}</strong>
                    <span>${traduceGen(st.genre)}</span>
                </div>
                <span class="btn-edit" style="padding: 6px 12px; font-size: 0.82rem;">+ Новая глава →</span>
            </a>
        `).join("");

        newChapterModal.style.display = "flex";
    });
}

if (closeNewChapterModalBtn) {
    closeNewChapterModalBtn.addEventListener("click", () => {
        newChapterModal.style.display = "none";
    });
}

if (newChapterModal) {
    newChapterModal.addEventListener("click", (e) => {
        if (e.target === newChapterModal) newChapterModal.style.display = "none";
    });
}

// Editare profil
openEditProfileBtn.addEventListener("click", () => {
    tempModalPhoto = currentProfileData.photoURL;
    modalAvatarPreview.src = tempModalPhoto;
    modalAvatarUrl.value = tempModalPhoto.startsWith("data:") ? "" : tempModalPhoto;
    modalNicknameInput.value = currentProfileData.nickname;
    modalBioInput.value = currentProfileData.bio || "";
    profileSaveStatus.innerText = "";
    editProfileModal.style.display = "flex";
});

closeEditProfileBtn.addEventListener("click", () => {
    editProfileModal.style.display = "none";
});

editProfileModal.addEventListener("click", (e) => {
    if (e.target === editProfileModal) editProfileModal.style.display = "none";
});

modalAvatarUrl.addEventListener("input", (e) => {
    const val = e.target.value.trim();
    if (val) {
        tempModalPhoto = val;
        modalAvatarPreview.src = tempModalPhoto;
    }
});

modalAvatarFile.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    tempModalPhoto = await proceseazaAvatarLocal(file, 300);
    modalAvatarPreview.src = tempModalPhoto;
    modalAvatarUrl.value = "";
});

saveProfileBtn.addEventListener("click", async () => {
    if (!currentUserObj) return;

    const newNickname = modalNicknameInput.value.trim();
    const newBio = modalBioInput.value.trim();

    if (!newNickname) {
        profileSaveStatus.style.color = "#f87171";
        profileSaveStatus.innerText = "Пожалуйста, введите никнейм.";
        return;
    }

    saveProfileBtn.disabled = true;
    saveProfileBtn.innerText = "Сохранение...";
    profileSaveStatus.innerText = "";

    try {
        await setDoc(doc(db, "users", currentUserObj.uid), {
            nickname: newNickname,
            photoURL: tempModalPhoto,
            bio: newBio,
            email: currentUserObj.email
        }, { merge: true });

        await updateProfile(currentUserObj, {
            displayName: newNickname,
            photoURL: tempModalPhoto.startsWith("http") ? tempModalPhoto : currentUserObj.photoURL
        });

        const myStoriesQ = query(collection(db, "stories"), where("authorId", "==", currentUserObj.uid));
        const myStoriesSnap = await getDocs(myStoriesQ);
        const updatePromises = [];
        myStoriesSnap.forEach((sDoc) => {
            updatePromises.push(updateDoc(doc(db, "stories", sDoc.id), { authorName: newNickname }));
        });
        await Promise.all(updatePromises);

        currentProfileData = {
            nickname: newNickname,
            photoURL: tempModalPhoto,
            bio: newBio
        };

        afiseazaProfilPePagina();
        await incarcaDashboard(currentUserObj);

        editProfileModal.style.display = "none";
    } catch (err) {
        console.error(err);
        profileSaveStatus.style.color = "#f87171";
        profileSaveStatus.innerText = "Ошибка сохранения: " + err.message;
    } finally {
        saveProfileBtn.disabled = false;
        saveProfileBtn.innerText = "💾 Сохранить изменения";
    }
});

async function incarcaDashboard(user) {
    const myStoriesList = document.getElementById("my-stories-list");
    const draftsList = document.getElementById("drafts-stories-list");

    try {
        const q = query(collection(db, "stories"), where("authorId", "==", user.uid));
        const snapshot = await getDocs(q);

        myStoriesList.innerHTML = "";
        draftsList.innerHTML = "";
        myStoriesListCache = [];

        const allDrafts = getAllUserDrafts(user.uid);
        let myCount = 0;
        let draftNovelsCount = 0;
        const myStoriesMap = {};
        const shownInDrafts = new Set();

        const userDocs = [];
        snapshot.forEach((docSnap) => {
            userDocs.push({ id: docSnap.id, ...docSnap.data() });
        });

        userDocs.sort((a, b) => {
            const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
            const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
            return tB - tA;
        });

        userDocs.forEach((story) => {
            const storyId = story.id;
            myStoriesMap[storyId] = story;
            myStoriesListCache.push(story);

            const nrScene = story.scenes?.length || 0;
            if (story.status === "draft" && nrScene === 0) {
                return;
            }

            const genTradus = traduceGen(story.genre);
            const myCard = document.createElement("div");
            myCard.className = "story-item-card";
            myCard.innerHTML = `
                <div class="story-item-top">
                    <span class="genre-pill">${genTradus}</span>
                    <span class="scene-count">${nrScene} опубл. сцен</span>
                </div>
                <h3>${story.title}</h3>
                <p class="story-desc-preview">${story.description}</p>
                <div class="card-actions-row">
                    ${nrScene > 0 ? `<a href="player.html?id=${storyId}" class="btn-edit" style="background: rgba(96,165,250,0.16); color: #93c5fd; border-color: rgba(96,165,250,0.4);">▶ Читать</a>` : ""}
                    <a href="editor.html?id=${storyId}" class="btn-edit">✏️ Редактировать</a>
                    <button class="btn-delete" data-id="${storyId}">🗑️ Удалить</button>
                </div>
            `;
            myStoriesList.appendChild(myCard);
            myCount++;
        });

        // 🧹 Ștergem automat din localStorage ciornele care nu mai există în Firebase
        let draftsCleaned = false;
        Object.keys(allDrafts).forEach((storyId) => {
            if (!myStoriesMap[storyId]) {
                delete allDrafts[storyId];
                draftsCleaned = true;
            }
        });
        if (draftsCleaned) {
            saveAllUserDrafts(user.uid, allDrafts);
        }

        // 1. Nuvelele care au capitole/scene salvate în ciornele locale
        Object.keys(allDrafts).forEach((storyId) => {
            const draftEntry = allDrafts[storyId];
            if (!draftEntry || !Array.isArray(draftEntry.draftScenes) || draftEntry.draftScenes.length === 0) {
                return;
            }

            const chaptersMap = {};
            draftEntry.draftScenes.forEach((sc) => {
                const capNr = Math.max(1, Number(sc.chapter) || 1);
                if (!chaptersMap[capNr]) chaptersMap[capNr] = [];
                chaptersMap[capNr].push(sc);
            });

            const chapterNumbers = Object.keys(chaptersMap).map(Number).sort((a, b) => a - b);
            if (chapterNumbers.length === 0) return;

            const novelTitle = myStoriesMap[storyId]?.title || draftEntry.title || "Без названия";
            const novelDesc = myStoriesMap[storyId]?.description || draftEntry.description || "Без описания";
            const chapterTitles = { ...(myStoriesMap[storyId]?.chapterTitles || {}), ...(draftEntry.chapterTitles || {}) };

            const draftCard = document.createElement("div");
            draftCard.className = "draft-novel-card";

            const chaptersHtml = chapterNumbers.map((capNr) => {
                const sceneCount = chaptersMap[capNr].length;
                const capCustomName = chapterTitles[capNr] || `Глава ${capNr}`;
                return `
                    <div class="draft-chapter-row">
                        <div class="draft-chapter-info">
                            <strong>${capCustomName}</strong>
                            <span>${sceneCount} сцен в черновике</span>
                        </div>
                        <div class="draft-chapter-actions">
                            <a href="player.html?id=${storyId}&preview=draft&chapter=${capNr}" target="_blank" class="btn-edit" style="padding: 6px 10px; font-size: 0.8rem; background: rgba(96,165,250,0.16); color: #93c5fd; border-color: rgba(96,165,250,0.4);">▶ Читать</a>
                            <a href="editor.html?id=${storyId}&draft=1&chapter=${capNr}" class="btn-edit" style="padding: 6px 10px; font-size: 0.8rem;">✏️ Редактировать</a>
                            <button type="button" class="btn-publish-draft-cap" data-story-id="${storyId}" data-chapter="${capNr}">🚀 Опубликовать</button>
                        </div>
                    </div>
                `;
            }).join("");

            draftCard.innerHTML = `
                <div class="draft-novel-header" role="button" tabindex="0">
                    <div class="draft-novel-meta">
                        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
                            <h3 style="margin: 0;">${novelTitle}</h3>
                            <span class="draft-count-badge">${chapterNumbers.length} гл.</span>
                        </div>
                        <p class="draft-short-desc">${novelDesc}</p>
                    </div>
                    <span class="draft-accordion-arrow">▾</span>
                </div>

                <div class="draft-chapters-collapse" style="display: none;">
                    ${chaptersHtml}
                </div>
            `;

            const headerEl = draftCard.querySelector(".draft-novel-header");
            const collapseEl = draftCard.querySelector(".draft-chapters-collapse");
            const arrowEl = draftCard.querySelector(".draft-accordion-arrow");

            headerEl.addEventListener("click", () => {
                const isClosed = collapseEl.style.display === "none";
                collapseEl.style.display = isClosed ? "flex" : "none";
                arrowEl.classList.toggle("open", isClosed);
            });

            draftsList.appendChild(draftCard);
            shownInDrafts.add(storyId);
            draftNovelsCount++;
        });

        // 2. Nuvelele-ciornă din Firestore care încă NU au capitole/scene
        userDocs.forEach((story) => {
            const nrScene = story.scenes?.length || 0;
            if (story.status === "draft" && nrScene === 0 && !shownInDrafts.has(story.id)) {
                const draftCard = document.createElement("div");
                draftCard.className = "story-item-card";
                draftCard.innerHTML = `
                    <div class="story-item-top">
                        <span class="genre-pill">${traduceGen(story.genre)}</span>
                        <span class="draft-count-badge">Черновик • 0 гл.</span>
                    </div>
                    <h3>${story.title || "Без названия"}</h3>
                    <p class="story-desc-preview">${story.description || "Без описания"}</p>
                    <div class="card-actions-row">
                        <a href="editor.html?id=${story.id}&newChapter=1" class="btn-edit">+ Новая глава</a>
                        <a href="editor.html?id=${story.id}" class="btn-edit">✏️ Редактировать</a>
                        <button class="btn-delete" data-id="${story.id}">🗑️ Удалить</button>
                    </div>
                `;
                draftsList.appendChild(draftCard);
                draftNovelsCount++;
            }
        });

        document.querySelectorAll(".btn-publish-draft-cap").forEach((btn) => {
            btn.addEventListener("click", async (e) => {
                e.stopPropagation();
                const sId = btn.dataset.storyId;
                const capToPublish = Number(btn.dataset.chapter);

                if (!confirm(`Опубликовать Главу ${capToPublish}? После публикации её смогут читать все пользователи.`)) {
                    return;
                }

                btn.disabled = true;
                btn.innerText = "Публикация...";

                try {
                    await publicaCapitolDinCiorna(user.uid, sId, capToPublish);
                    await incarcaDashboard(user);
                } catch (err) {
                    console.error(err);
                    alert("Ошибка публикации: " + err.message);
                    btn.disabled = false;
                    btn.innerText = "🚀 Опубликовать";
                }
            });
        });

        document.querySelectorAll(".btn-delete").forEach((btn) => {
            btn.addEventListener("click", async () => {
                if (confirm("Вы уверены, что хотите навсегда удалить эту историю?")) {
                    const sId = btn.dataset.id;
                    await deleteDoc(doc(db, "stories", sId));

                    const drafts = getAllUserDrafts(user.uid);
                    delete drafts[sId];
                    saveAllUserDrafts(user.uid, drafts);

                    incarcaDashboard(user);
                }
            });
        });

        if (myCount === 0) {
            myStoriesList.innerHTML = `<p class="empty-state">Вы ещё не создали ни одной истории.</p>`;
        }
        if (draftNovelsCount === 0) {
            draftsList.innerHTML = `<p class="empty-state">У вас пока нет неопубликованных черновиков глав.</p>`;
        }
    } catch (err) {
        console.error(err);
        myStoriesList.innerHTML = `<p class="error-msg">Ошибка загрузки: ${err.message}</p>`;
    }
}

async function publicaCapitolDinCiorna(uid, storyId, chapterNumber) {
    const drafts = getAllUserDrafts(uid);
    const draftEntry = drafts[storyId];
    if (!draftEntry) return;

    const storyRef = doc(db, "stories", storyId);
    const storySnap = await getDoc(storyRef);
    if (!storySnap.exists()) return;

    const publishedData = storySnap.data();
    const existingPublishedScenes = Array.isArray(publishedData.scenes) ? publishedData.scenes : [];

    const otherChaptersScenes = existingPublishedScenes.filter(sc => (Number(sc.chapter) || 1) !== chapterNumber);
    const newChapterScenes = draftEntry.draftScenes.filter(sc => (Number(sc.chapter) || 1) === chapterNumber);

    const mergedScenes = [...otherChaptersScenes, ...newChapterScenes].sort(
        (a, b) => (Number(a.chapter) || 1) - (Number(b.chapter) || 1)
    );

    const mergedChapterTitles = {
        ...(publishedData.chapterTitles || {}),
        ...(draftEntry.chapterTitles || {})
    };

    await updateDoc(storyRef, {
        title: draftEntry.title || publishedData.title,
        genre: draftEntry.genre || publishedData.genre,
        totalChapters: Math.max(Number(draftEntry.totalChapters) || 1, Number(publishedData.totalChapters) || 1, chapterNumber),
        description: draftEntry.description || publishedData.description,
        coverImage: draftEntry.coverImage !== undefined ? draftEntry.coverImage : publishedData.coverImage,
        design: draftEntry.design || publishedData.design,
        characters: draftEntry.characters || publishedData.characters,
        backgrounds: draftEntry.backgrounds || publishedData.backgrounds,
        chapterTitles: mergedChapterTitles,
        scenes: mergedScenes,
        status: "published", // ← Devine publicată când publici primul ei capitol
        updatedAt: serverTimestamp()
    });

    draftEntry.draftScenes = draftEntry.draftScenes.filter(sc => (Number(sc.chapter) || 1) !== chapterNumber);
    if (draftEntry.draftScenes.length === 0) {
        delete drafts[storyId];
    } else {
        drafts[storyId] = draftEntry;
    }
    saveAllUserDrafts(uid, drafts);
}