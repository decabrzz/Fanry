let povesteCurenta = null;
let scenaCurentaId = null;
let puncte = { curaj: 0, farmec: 0 };

// La încărcarea paginii, afișăm poveștile în bibliotecă
window.onload = () => {
    incarcaBiblioteca();
};

function arataEcran(idEcran) {
    document.querySelectorAll('.ecran').forEach(ecran => {
        ecran.classList.remove('activ');
    });
    document.getElementById(idEcran).classList.add('activ');
}

function incarcaBiblioteca() {
    const container = document.getElementById('lista-povesti');
    container.innerHTML = '';

    bazaDeDatePovesti.forEach(poveste => {
        const card = document.createElement('div');
        card.className = 'card-poveste';
        card.innerHTML = `
            <div class="coperta-simulata" style="background: ${poveste.culoareCard}">
                ${poveste.emoji}
            </div>
            <div class="card-info">
                <h3>${poveste.titlu}</h3>
                <p>de ${poveste.autor} • ${poveste.descriere}</p>
                <button class="btn-primar" onclick="pornestePovestea('${poveste.id}')">▶ Joacă</button>
            </div>
        `;
        container.appendChild(card);
    });
}

function pornestePovestea(idPoveste) {
    povesteCurenta = bazaDeDatePovesti.find(p => p.id === idPoveste);
    puncte = { curaj: 0, farmec: 0 };
    actualizeazaStats();
    arataEcran('player');
    incarcaScena(povesteCurenta.scenaStart);
}

function incarcaScena(idScena) {
    scenaCurentaId = idScena;
    const scena = povesteCurenta.scene[idScena];

    // Actualizare text și vorbitor
    document.getElementById('scena-vorbitor').innerText = scena.vorbitor;
    document.getElementById('scena-text').innerText = scena.text;

    // Actualizare fundal (suportă atât culori CSS cât și link-uri de imagini)
    const ecranTelefon = document.getElementById('scena-fundal');
    if (scena.fundal.startsWith('http')) {
        ecranTelefon.style.backgroundImage = `url('${scena.fundal}')`;
    } else {
        ecranTelefon.style.background = scena.fundal;
    }

    // Actualizare personaj
    const imgPersonaj = document.getElementById('scena-personaj');
    if (scena.personaj) {
        imgPersonaj.src = scena.personaj;
        imgPersonaj.style.display = 'block';
    } else {
        imgPersonaj.style.display = 'none';
    }

    // Gestionare butoane de alegeri
    const zonaAlegeri = document.getElementById('zona-alegeri');
    const indicatorClick = document.getElementById('indicator-click');
    zonaAlegeri.innerHTML = '';

    if (scena.alegeri && scena.alegeri.length > 0) {
        indicatorClick.style.display = 'none'; // Ascundem "Apasă pentru a continua"
        scena.alegeri.forEach(alegere => {
            const btn = document.createElement('button');
            btn.className = 'btn-alegere';
            btn.innerText = alegere.text;
            btn.onclick = (e) => {
                e.stopPropagation(); // Previne declanșarea click-ului de pe caseta de dialog
                if (alegere.stat) {
                    puncte[alegere.stat]++;
                    actualizeazaStats();
                }
                incarcaScena(alegere.urmatoarea);
            };
            zonaAlegeri.appendChild(btn);
        });
    } else {
        indicatorClick.style.display = 'block';
    }
}

function urmatoareaReplica() {
    const scena = povesteCurenta.scene[scenaCurentaId];
    // Dacă scena are alegeri, jucătorul este obligat să apese pe un buton
    if (scena.alegeri && scena.alegeri.length > 0) return;

    if (scena.urmatoarea) {
        incarcaScena(scena.urmatoarea);
    } else {
        arataEcran('biblioteca');
    }
}

function actualizeazaStats() {
    document.getElementById('afisaj-puncte').innerText = 
        `Curaj: ${puncte.curaj} | Farmec: ${puncte.farmec}`;
}

// Funcție simplă pentru Editorul Demo
function adaugaScenaInEditor() {
    const vorbitor = document.getElementById('ed-vorbitor').value || "Necunoscut";
    const text = document.getElementById('ed-text').value;
    const fundal = document.getElementById('ed-fundal').value;

    if (!text) {
        alert("Scrie un text pentru replică!");
        return;
    }

    const idNou = "scena_custom_" + Date.now();
    const poveste = bazaDeDatePovesti[0];

    // Legăm scena nouă înainte de final
    poveste.scene["s3_curaj"].urmatoarea = idNou;
    poveste.scene["s3_farmec"].urmatoarea = idNou;

    poveste.scene[idNou] = {
        vorbitor: vorbitor,
        text: text,
        fundal: fundal,
        personaj: `https://api.dicebear.com/9.x/adventurer/svg?seed=${vorbitor}`,
        urmatoarea: "final"
    };

    alert("Scena a fost adăugată! Pornim povestea...");
    pornestePovestea(poveste.id);
}