import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { collection, getDocs, deleteDoc, doc, orderBy, query } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    incarcaDashboard(user);
});

async function incarcaDashboard(user) {
    const myStoriesList = document.getElementById("my-stories-list");
    const communityList = document.getElementById("community-stories-list");

    try {
        const q = query(collection(db, "stories"), orderBy("createdAt", "desc"));
        const snapshot = await getDocs(q);

        myStoriesList.innerHTML = "";
        communityList.innerHTML = "";

        let myCount = 0;
        let commCount = 0;

        snapshot.forEach((docSnap) => {
            const story = docSnap.data();
            const storyId = docSnap.id;
            const nrScene = story.scenes?.length || 0;

            // Card pentru Poveștile Mele (cu Editare și Ștergere)
            if (story.authorId === user.uid) {
                const myCard = document.createElement("div");
                myCard.className = "story-item-card";
                myCard.innerHTML = `
                    <div class="story-item-top">
                        <span class="genre-pill">${story.genre}</span>
                        <span class="scene-count">${nrScene} scene</span>
                    </div>
                    <h3>${story.title}</h3>
                    <p class="story-desc-preview">${story.description}</p>
                    <div class="card-actions-row">
                        <a href="editor.html?id=${storyId}" class="btn-edit">✏️ Editează</a>
                        <button class="btn-delete" data-id="${storyId}">🗑️ Șterge</button>
                    </div>
                `;
                myStoriesList.appendChild(myCard);
                myCount++;
            }

            // Card pentru Biblioteca Comunitate
            const commCard = document.createElement("div");
            commCard.className = "story-item-card";
            commCard.innerHTML = `
                <div class="story-item-top">
                    <span class="genre-pill">${story.genre}</span>
                    <span class="scene-count">${nrScene} scene</span>
                </div>
                <h3>${story.title}</h3>
                <p class="story-meta">de ${story.authorName}</p>
                <p class="story-desc-preview">${story.description}</p>
            `;
            communityList.appendChild(commCard);
            commCount++;
        });

        // Evenimente pentru butoanele de ștergere
        document.querySelectorAll(".btn-delete").forEach((btn) => {
            btn.addEventListener("click", async () => {
                if (confirm("Sigur vrei să ștergi definitiv această poveste?")) {
                    await deleteDoc(doc(db, "stories", btn.dataset.id));
                    incarcaDashboard(user);
                }
            });
        });

        if (myCount === 0) {
            myStoriesList.innerHTML = `<p class="empty-state">Nu ai creat nicio poveste încă.</p>`;
        }
        if (commCount === 0) {
            communityList.innerHTML = `<p class="empty-state">Nu există povești publicate încă.</p>`;
        }
    } catch (err) {
        console.error(err);
        myStoriesList.innerHTML = `<p class="error-msg">Eroare la încărcare: ${err.message}</p>`;
    }
}