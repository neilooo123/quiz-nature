// Navigation entre les écrans (via l'adresse #/…) et affichage.
//
//   #/                                       accueil : choix du taxon
//   #/<taxon>[/<groupe>…]                    sous-groupes et quiz (ex. Mammifères > Chiroptères)
//   #/<taxon>[/<groupe>…]/<quiz>             sélection des espèces
//   #/<taxon>[/<groupe>…]/<quiz>/jeu         questions
//   #/<taxon>[/<groupe>…]/<quiz>/resume      résumé

(function () {
  const { icone, normaliser, echapper, formaterDuree, auHasard, stockage } = window.Outils;
  const app = document.getElementById("app");
  const fil = document.getElementById("fil-ariane");
  const sourceQuiz = document.getElementById("source-quiz");
  // Photos des espèces (data/photos-especes.js, venues d'iNaturalist), par id d'espèce.
  const PHOTOS = new Map(((window.QUIZ_DONNEES || {}).photos || []).map((e) => [e.id, e.photos]));
  const MINIMUM_ESPECES = 2;
  // Étapes d'un quiz après la sélection, avec leur nom dans le fil d'Ariane.
  const ETAPES = { jeu: "Quiz", resume: "Résumé", revision: "Révision" };

  let session = null; // SessionQuiz en cours, ou terminée pour le résumé
  let revision = null; // PaquetRevision des cartes de révision en cours
  let nettoyages = []; // appelées en quittant l'écran (arrêt des sons…)

  document.querySelectorAll("[data-icone]").forEach((el) => (el.innerHTML = icone(el.dataset.icone)));

  // ---------- Routage ----------

  function chemin(...parties) {
    return "#/" + parties.map(encodeURIComponent).join("/");
  }

  // Descend dans le catalogue : taxon, sous-groupes éventuels, puis quiz et étape.
  function lireRoute() {
    const parties = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    const noeuds = [];
    let enfants = window.CATALOGUE;
    let i = 0;
    for (; i < parties.length; i++) {
      const noeud = enfants.find((n) => n.id === parties[i]);
      if (!noeud) break;
      noeuds.push(noeud);
      enfants = noeud.groupes || [];
    }
    const dernier = noeuds[noeuds.length - 1];
    const quiz = dernier && (dernier.quiz || []).find((q) => q.id === parties[i]);
    if (quiz) i++;
    const etape = quiz && Object.keys(ETAPES).includes(parties[i]) ? parties[i++] : undefined;
    return { noeuds, quiz, etape, reconnue: i === parties.length };
  }

  function nbQuiz(noeud) {
    return (noeud.quiz || []).length + (noeud.groupes || []).reduce((total, g) => total + nbQuiz(g), 0);
  }

  function especesDu(quiz) {
    return (window.QUIZ_DONNEES || {})[quiz.donnees] || [];
  }

  function rendre() {
    nettoyages.forEach((f) => f());
    nettoyages = [];

    const { noeuds, quiz, etape, reconnue } = lireRoute();
    // Ids de l'adresse jusqu'au quiz (ou jusqu'au dernier groupe) : base des liens.
    const base = noeuds.map((n) => n.id).concat(quiz ? [quiz.id] : []);

    // Adresse inconnue, ou partie terminée / jamais commencée : on remonte au dernier niveau valide.
    if (!reconnue) return location.replace(chemin(...base));
    if (etape === "jeu" && (!session || session.quiz !== quiz || session.terminee)) {
      return location.replace(chemin(...base));
    }
    if (etape === "resume" && (!session || session.quiz !== quiz)) return location.replace(chemin(...base));
    if (etape === "revision" && (!revision || revision.quiz !== quiz)) return location.replace(chemin(...base));

    if (!noeuds.length) ecranAccueil();
    else if (!quiz) ecranNoeud(noeuds[noeuds.length - 1], base);
    else if (etape === "jeu") ecranJeu(base, quiz);
    else if (etape === "resume") ecranResume(base, quiz);
    else if (etape === "revision") ecranRevision(base, quiz);
    else ecranSelection(base, quiz);

    afficherFil(noeuds, quiz, etape);
    afficherSource(quiz);
  }

  // Bas de page : source des données du quiz affiché (rien en dehors des quiz).
  function afficherSource(quiz) {
    let texte = (quiz && quiz.source) || "";
    if (texte.includes("{sources}")) {
      const sources = [...new Set(especesDu(quiz).map((e) => e.source).filter(Boolean))];
      texte = texte.replace("{sources}", sources.sort((a, b) => a.localeCompare(b, "fr")).join(", "));
    }
    if (quiz && especesDu(quiz).some((e) => PHOTOS.has(e.id))) {
      texte += " Photos : iNaturalist (auteur et licence sous chaque photo).";
    }
    sourceQuiz.textContent = texte;
    sourceQuiz.hidden = !texte;
  }

  // Remplace le contenu de la page ; renvoie l'élément de l'écran (pour y brancher les événements).
  function afficher(html, { focusTitre = true } = {}) {
    app.innerHTML = `<div class="ecran">${html}</div>`;
    window.scrollTo(0, 0);
    const titre = app.querySelector("h1");
    if (focusTitre && titre) titre.focus({ preventScroll: true });
    return app.firstElementChild;
  }

  // Accord des libellés : « les oiseaux sélectionnés » / « les chauves-souris sélectionnées ».
  function accord(quiz, masculin, feminin) {
    return quiz.libelles.feminin ? feminin : masculin;
  }

  function enteteDePage(titre, sousTitre) {
    return `<div class="titre-page"><h1 tabindex="-1">${echapper(titre)}</h1><p>${echapper(sousTitre)}</p></div>`;
  }

  function afficherFil(noeuds, quiz, etape) {
    const ids = noeuds.map((n) => n.id);
    // Sur téléphone, faute de place, seul le dernier niveau reste affiché.
    const elements = noeuds.map((n, i) =>
      i === noeuds.length - 1 && !quiz
        ? courantFil(n.nom)
        : lienFil(chemin(...ids.slice(0, i + 1)), n.nom, true)
    );
    if (quiz) {
      elements.push(etape ? lienFil(chemin(...ids, quiz.id), quiz.nom) : courantFil(quiz.nom));
    }
    if (etape) elements.push(courantFil(ETAPES[etape]));
    fil.innerHTML = elements.join("");
  }

  function lienFil(href, texte, masquable) {
    return `<span class="fil-element${masquable ? " fil-masquable" : ""}"><span class="separateur">${icone("chevronDroite")}</span><a href="${href}">${echapper(texte)}</a></span>`;
  }

  function courantFil(texte) {
    return `<span class="fil-element"><span class="separateur">${icone("chevronDroite")}</span><span aria-current="page">${echapper(texte)}</span></span>`;
  }

  // Petits boutons ▶ portant data-son : un seul lecteur partagé, un seul son à la fois.
  function brancherBoutonsSon(ecran) {
    const audio = new Audio();
    let boutonActif = null;
    const majBouton = () => {
      if (boutonActif) boutonActif.innerHTML = icone(audio.paused ? "lecture" : "pause", "icone--plein");
    };
    audio.addEventListener("play", majBouton);
    audio.addEventListener("pause", majBouton);
    nettoyages.push(() => {
      audio.pause();
      audio.removeAttribute("src");
    });

    ecran.addEventListener("click", (e) => {
      const bouton = e.target.closest("[data-son]");
      if (!bouton) return;
      if (bouton === boutonActif && !audio.paused) return audio.pause();
      if (boutonActif && boutonActif !== bouton) boutonActif.innerHTML = icone("lecture", "icone--plein");
      if (bouton !== boutonActif) audio.src = bouton.dataset.son;
      boutonActif = bouton;
      audio.play().catch(() => {});
    });
  }

  // Crédit d'une photo : obligatoire avec les licences Creative Commons.
  function creditPhoto(photo) {
    return `${photo.licence === "CC0" ? "" : "© "}${photo.auteur} (${photo.licence}), iNaturalist`;
  }

  // Les photos d'une espèce, chacune avec son crédit et un lien vers sa page iNaturalist.
  function htmlPhotos(espece) {
    const photos = (espece && PHOTOS.get(espece.id)) || [];
    if (!photos.length) return "";
    return `<div class="photos">${photos
      .map(
        (p) => `
        <figure class="photo">
          <a href="${echapper(p.lien)}" target="_blank" rel="noopener" title="Voir la photo sur iNaturalist">
            <img src="${echapper(p.image)}" alt="Photo : ${echapper(espece.nom)}" loading="lazy">
          </a>
          <figcaption>${echapper(creditPhoto(p))}</figcaption>
        </figure>`
      )
      .join("")}</div>`;
  }

  // ---------- Écran 1 : accueil ----------

  // Carte d'un taxon ou d'un sous-groupe ; grisée tant qu'il n'a aucun quiz.
  function carteNoeud(noeud, href) {
    const nb = nbQuiz(noeud);
    const contenu = `
      <span class="carte-icone">${icone(noeud.icone)}</span>
      <div><h2>${echapper(noeud.nom)}</h2><p>${echapper(noeud.description)}</p></div>
      ${nb ? `<span class="badge badge--accent">${nb} quiz</span>` : `<span class="badge">Bientôt disponible</span>`}`;
    return nb
      ? `<a class="carte" href="${href}">${contenu}</a>`
      : `<div class="carte carte--inactive" aria-disabled="true">${contenu}</div>`;
  }

  function ecranAccueil() {
    afficher(`
      ${enteteDePage("Que veux-tu réviser ?", "Choisis un taxon ou le vocabulaire.")}
      <div class="grille-cartes">${window.CATALOGUE.map((t) => carteNoeud(t, chemin(t.id))).join("")}</div>`);
  }

  // ---------- Écran 2 : sous-groupes et quiz d'un taxon ----------

  function ecranNoeud(noeud, base) {
    const groupes = noeud.groupes || [];
    const cartes = groupes
      .map((g) => carteNoeud(g, chemin(...base, g.id)))
      .concat(
        (noeud.quiz || []).map((quiz) => {
          const nb = especesDu(quiz).length;
          return `
            <a class="carte" href="${chemin(...base, quiz.id)}">
              <span class="carte-icone">${icone(quiz.icone)}</span>
              <div><h2>${echapper(quiz.nom)}</h2><p>${echapper(quiz.description)}</p></div>
              <span class="badge badge--accent">${nb} ${echapper(nb > 1 ? quiz.libelles.pluriel : quiz.libelles.singulier)}</span>
            </a>`;
        })
      );
    const consigne = groupes.length ? "Choisis un groupe." : "Choisis le quiz que tu veux faire.";
    afficher(`
      ${enteteDePage(noeud.nom, consigne)}
      ${cartes.length ? `<div class="grille-cartes">${cartes.join("")}</div>` : `<p class="vide">Aucun quiz pour l’instant : bientôt disponible.</p>`}`);
  }

  // ---------- Écran 3 : sélection des espèces ----------

  // Une entrée peut appartenir à plusieurs groupes (un mot de vocabulaire à plusieurs thèmes).
  function grouperEspeces(especes, fusionnerSeules) {
    const parGroupe = new Map();
    especes.forEach((e) => {
      (e.groupes || [e.groupe]).forEach((nom) => {
        if (!parGroupe.has(nom)) parGroupe.set(nom, []);
        parGroupe.get(nom).push(e);
      });
    });
    const groupes = [];
    const seules = [];
    [...parGroupe.entries()]
      .sort(([a], [b]) => normaliser(a).localeCompare(normaliser(b)))
      .forEach(([nom, liste]) =>
        fusionnerSeules && liste.length === 1 ? seules.push(...liste) : groupes.push({ nom, especes: liste })
      );
    // Les genres d'oiseaux à une seule espèce sont réunis pour éviter une multitude de petits blocs.
    if (seules.length) {
      seules.sort((a, b) => normaliser(a.nom).localeCompare(normaliser(b.nom)));
      groupes.push({ nom: "Autres espèces", especes: seules });
    }
    return groupes;
  }

  // Sections (catégories de sons) dans l'ordre des données, chacune découpée en groupes.
  function decouperEnSections(especes, fusionnerSeules) {
    const parCategorie = new Map();
    especes.forEach((e) => {
      const nom = e.categorie || "";
      if (!parCategorie.has(nom)) parCategorie.set(nom, []);
      parCategorie.get(nom).push(e);
    });
    return [...parCategorie.entries()].map(([nom, liste]) => ({ nom, groupes: grouperEspeces(liste, fusionnerSeules) }));
  }

  function ecranSelection(base, quiz) {
    const L = quiz.libelles;
    const especes = especesDu(quiz);
    const cleStockage = "quiz-nature:selection:" + quiz.id;
    const existantes = new Set(especes.map((e) => e.id));
    const selection = new Set(stockage.lire(cleStockage, []).filter((id) => existantes.has(id)));
    const sections = decouperEnSections(especes, quiz.type !== "vocabulaire");
    const avecTitres = sections.length > 1;
    // Sections dépliées (repliées par défaut pour garder la liste courte sur téléphone).
    const cleOuvertes = "quiz-nature:sections-ouvertes:" + quiz.id;
    const ouvertes = new Set(stockage.lire(cleOuvertes, []));
    const cleMode = "quiz-nature:mode:" + quiz.id;
    const modeMemorise = stockage.lire(cleMode, null);
    const modes = quiz.modes || [];
    const modeParDefaut = modes.some((m) => m.id === modeMemorise) ? modeMemorise : modes[0]?.id;
    let numeroGroupe = 0;

    const htmlGroupe = (groupe, s) => {
      const i = numeroGroupe++;
      return `
          <div class="groupe" role="group" aria-labelledby="groupe-${i}">
            <label class="groupe-entete">
              <input type="checkbox" data-groupe="${i}">
              <span id="groupe-${i}">${echapper(groupe.nom)}</span>
              <span class="compte" data-compte="${i}"></span>
            </label>
            <ul>
              ${groupe.especes
                .map(
                  (e) => `
                <li class="espece" data-cle="${echapper(normaliser(e.nom))}">
                  <input type="checkbox" id="case-${i}-${e.id}" value="${e.id}" data-dans="${i}" data-section="${s}">
                  ${e.sons ? `<button type="button" class="bouton-ecoute" data-son="${echapper(e.sons[0])}" aria-label="Écouter : ${echapper(e.nom)}">${icone("lecture", "icone--plein")}</button>` : ""}
                  <label for="case-${i}-${e.id}">${echapper(e.nom)}</label>
                  ${e.sons && e.sons.length > 1 ? `<span class="espece-sons">${e.sons.length} sons</span>` : ""}
                </li>`
                )
                .join("")}
            </ul>
          </div>`;
    };

    const ecran = afficher(`
      ${enteteDePage(quiz.nom, `Coche les ${L.pluriel} sur ${accord(quiz, "lesquels", "lesquelles")} portera le quiz.`)}
      <div class="barre-outils">
        <label class="champ">
          ${icone("loupe")}
          <input type="search" data-filtre placeholder="Filtrer les ${echapper(L.pluriel)}…" aria-label="Filtrer les ${echapper(L.pluriel)}">
        </label>
        <button type="button" class="bouton bouton--contour" data-action="tout-cocher">Tout cocher</button>
        <button type="button" class="bouton bouton--contour" data-action="tout-decocher">Tout décocher</button>
      </div>
      ${
        modes.length
          ? `<fieldset class="choix-mode">
              <legend>Type de questions</legend>
              <div class="segments">
                ${modes
                  .map(
                    (m) =>
                      `<label class="segment"><input type="radio" name="mode" value="${m.id}"${m.id === modeParDefaut ? " checked" : ""}><span>${echapper(m.nom)}</span></label>`
                  )
                  .join("")}
              </div>
            </fieldset>`
          : ""
      }
      <p class="vide" data-aucun hidden>${accord(quiz, "Aucun", "Aucune")} ${echapper(L.singulier)} ne correspond à ta recherche.</p>
      ${sections
        .map(
          (section, s) => `
        <section class="categorie${avecTitres && !ouvertes.has(section.nom) ? " categorie--repliee" : ""}" data-nom-section="${echapper(section.nom)}">
          ${
            avecTitres
              ? `<div class="categorie-entete">
                  <input type="checkbox" data-section-case="${s}" aria-label="Tout cocher : ${echapper(section.nom)}">
                  <h2>
                    <button type="button" class="categorie-bascule" data-bascule aria-controls="section-${s}" aria-expanded="${ouvertes.has(section.nom)}">
                      <span class="categorie-titre">
                        <span>${echapper(section.nom)}</span>
                        <span class="compte" data-compte-section="${s}"></span>
                      </span>
                      ${icone("chevronBas", "categorie-chevron")}
                    </button>
                  </h2>
                </div>`
              : ""
          }
          <div class="groupes" id="section-${s}">${section.groupes.map((groupe) => htmlGroupe(groupe, s)).join("")}</div>
        </section>`
        )
        .join("")}
      <div class="barre-bas">
        <div class="conteneur barre-bas-contenu">
          <div class="barre-bas-info" aria-live="polite">
            <span data-compteur></span>
            <small data-aide></small>
          </div>
          <div class="barre-bas-boutons">
            <button type="button" class="bouton bouton--contour bouton--grand" data-action="reviser">${icone("cartes")} Réviser</button>
            <button type="button" class="bouton bouton--grand" data-action="commencer">Commencer ${icone("flecheDroite")}</button>
          </div>
        </div>
      </div>`);

    const casesEspeces = [...ecran.querySelectorAll("input[data-dans]")];
    const casesGroupes = [...ecran.querySelectorAll("input[data-groupe]")];
    const casesSections = [...ecran.querySelectorAll("input[data-section-case]")];
    const filtre = ecran.querySelector("[data-filtre]");
    const boutonCommencer = ecran.querySelector('[data-action="commencer"]');

    const estVisible = (c) => !c.closest("li").hidden && !c.closest(".groupe").hidden;

    function cocher(cases, oui) {
      cases.forEach((c) => {
        c.checked = oui;
        oui ? selection.add(c.value) : selection.delete(c.value);
      });
      mettreAJour();
    }

    // Case d'un groupe ou d'une section : cochée, à moitié (tiret) ou vide.
    function majCaseParente(caseParente, dedans, compte) {
      const nb = dedans.filter((c) => c.checked).length;
      caseParente.checked = nb === dedans.length;
      caseParente.indeterminate = nb > 0 && nb < dedans.length;
      compte.textContent = `${nb} / ${dedans.length}`;
    }

    function mettreAJour() {
      // Un même mot peut avoir une case dans plusieurs thèmes : toutes suivent la sélection.
      casesEspeces.forEach((c) => (c.checked = selection.has(c.value)));
      casesGroupes.forEach((c) =>
        majCaseParente(
          c,
          casesEspeces.filter((x) => x.dataset.dans === c.dataset.groupe),
          ecran.querySelector(`[data-compte="${c.dataset.groupe}"]`)
        )
      );
      casesSections.forEach((c) =>
        majCaseParente(
          c,
          casesEspeces.filter((x) => x.dataset.section === c.dataset.sectionCase),
          ecran.querySelector(`[data-compte-section="${c.dataset.sectionCase}"]`)
        )
      );
      const nb = selection.size;
      ecran.querySelector("[data-compteur]").innerHTML =
        `Sélection : <strong>${nb}</strong> / ${especes.length} ${echapper(L.pluriel)}`;
      ecran.querySelector("[data-aide]").textContent =
        nb < MINIMUM_ESPECES ? `Coche au moins ${MINIMUM_ESPECES} ${L.pluriel} pour commencer.` : "";
      boutonCommencer.disabled = nb < MINIMUM_ESPECES;
      ecran.querySelector('[data-action="reviser"]').disabled = nb === 0;
      stockage.ecrire(cleStockage, [...selection]);
    }

    // Pendant une recherche, les sections repliées s'ouvrent pour montrer les résultats.
    function majBascules() {
      const recherche = ecran.classList.contains("ecran--recherche");
      ecran.querySelectorAll("[data-bascule]").forEach((bouton) => {
        const repliee = bouton.closest(".categorie").classList.contains("categorie--repliee");
        bouton.setAttribute("aria-expanded", String(recherche || !repliee));
      });
    }

    function basculer(section) {
      const repliee = section.classList.toggle("categorie--repliee");
      const nom = section.dataset.nomSection;
      repliee ? ouvertes.delete(nom) : ouvertes.add(nom);
      stockage.ecrire(cleOuvertes, [...ouvertes]);
      majBascules();
      // En repliant une longue section, ramène son titre à l'écran.
      const haut = section.getBoundingClientRect().top - document.querySelector(".entete").offsetHeight;
      if (repliee && haut < 0) window.scrollBy(0, haut - 8);
    }

    filtre.addEventListener("input", () => {
      const mots = normaliser(filtre.value).split(" ").filter(Boolean);
      ecran.classList.toggle("ecran--recherche", mots.length > 0);
      majBascules();
      let total = 0;
      ecran.querySelectorAll(".groupe").forEach((groupe) => {
        let nb = 0;
        groupe.querySelectorAll("li").forEach((li) => {
          const ok = mots.every((m) => li.dataset.cle.includes(m));
          li.hidden = !ok;
          if (ok) nb++;
        });
        groupe.hidden = nb === 0;
        total += nb;
      });
      ecran.querySelectorAll(".categorie").forEach((section) => {
        section.hidden = !section.querySelector(".groupe:not([hidden])");
      });
      ecran.querySelector("[data-aucun]").hidden = total > 0;
    });

    ecran.addEventListener("change", (e) => {
      const c = e.target;
      if (c.matches("input[data-dans]")) {
        cocher([c], c.checked);
      } else if (c.matches("input[data-groupe]")) {
        cocher(casesEspeces.filter((x) => x.dataset.dans === c.dataset.groupe && estVisible(x)), c.checked);
      } else if (c.matches("input[data-section-case]")) {
        cocher(casesEspeces.filter((x) => x.dataset.section === c.dataset.sectionCase && estVisible(x)), c.checked);
      } else if (c.name === "mode") {
        stockage.ecrire(cleMode, c.value);
      }
    });

    brancherBoutonsSon(ecran);

    ecran.addEventListener("click", (e) => {
      const bascule = e.target.closest("[data-bascule]");
      if (bascule) basculer(bascule.closest(".categorie"));
      const action = e.target.closest("[data-action]")?.dataset.action;
      if (action === "tout-cocher") cocher(casesEspeces.filter(estVisible), true);
      if (action === "tout-decocher") cocher(casesEspeces.filter(estVisible), false);
      if (action === "commencer") {
        session = new window.SessionQuiz(quiz, especes.filter((x) => selection.has(x.id)), {
          mode: ecran.querySelector('input[name="mode"]:checked')?.value || quiz.mode,
          toutes: especes,
        });
        location.hash = chemin(...base, "jeu");
      }
      if (action === "reviser") {
        revision = new window.PaquetRevision(quiz, especes.filter((x) => selection.has(x.id)));
        location.hash = chemin(...base, "revision");
      }
    });

    mettreAJour();
  }

  // ---------- Écran 4 : jeu ----------

  // Une réponse telle qu'affichée : avec l'unité pour une plage (« 240 à 290 mm »),
  // en italique pour un nom latin.
  function htmlReponse(quiz, valeur) {
    const texte = echapper(quiz.unite ? `${valeur} ${quiz.unite}` : valeur);
    return quiz.italique ? `<i>${texte}</i>` : texte;
  }

  function creerLecteur(src) {
    const audio = new Audio(src);
    audio.preload = "auto";
    const element = document.createElement("div");
    element.className = "lecteur";
    element.innerHTML = `
      <button type="button" class="lecteur-bouton" aria-label="Écouter">${icone("lecture", "icone--plein")}</button>
      <div class="lecteur-piste">
        <input type="range" min="0" max="1000" value="0" aria-label="Position dans l’enregistrement">
        <div class="lecteur-temps"><span>0:00</span><span>0:00</span></div>
      </div>`;
    const bouton = element.querySelector("button");
    const piste = element.querySelector("input");
    const [tempsActuel, tempsTotal] = element.querySelectorAll(".lecteur-temps span");
    let deplacement = false;

    function majBouton() {
      const enLecture = !audio.paused;
      bouton.innerHTML = icone(enLecture ? "pause" : "lecture", "icone--plein");
      bouton.setAttribute("aria-label", enLecture ? "Mettre en pause" : "Écouter");
    }

    bouton.addEventListener("click", () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()));
    audio.addEventListener("play", majBouton);
    audio.addEventListener("pause", majBouton);
    audio.addEventListener("loadedmetadata", () => (tempsTotal.textContent = formaterDuree(audio.duration)));
    audio.addEventListener("timeupdate", () => {
      if (deplacement || !audio.duration) return;
      piste.value = (audio.currentTime / audio.duration) * 1000;
      tempsActuel.textContent = formaterDuree(audio.currentTime);
    });
    audio.addEventListener("error", () => (tempsActuel.textContent = "Son indisponible"));
    piste.addEventListener("input", () => {
      deplacement = true;
      if (audio.duration) tempsActuel.textContent = formaterDuree((piste.value / 1000) * audio.duration);
    });
    piste.addEventListener("change", () => {
      if (audio.duration) audio.currentTime = (piste.value / 1000) * audio.duration;
      deplacement = false;
    });

    return {
      element,
      lire() {
        audio.play().catch(() => {}); // lecture auto parfois bloquée : le bouton reste disponible
      },
      arreter() {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      },
    };
  }

  function ecranJeu(base, quiz) {
    const L = quiz.libelles;
    const ecran = afficher(
      `
      <div class="jeu-entete">
        <div class="jeu-compteurs">
          <span class="numero" data-numero></span>
          <span class="badge badge--accent" data-score></span>
        </div>
        <button type="button" class="bouton bouton--danger bouton--petit" data-action="fin">${icone("drapeau")} Mettre fin au quiz</button>
      </div>
      <section class="carte-jeu${quiz.type === "image-qcm" ? " carte-jeu--large" : ""}" data-carte></section>`,
      { focusTitre: false }
    );
    const carte = ecran.querySelector("[data-carte]");
    const options = session.especes
      .map((e) => ({ valeur: e.nom, libelle: e.nom }))
      .sort((a, b) => normaliser(a.libelle).localeCompare(normaliser(b.libelle)));
    let lecteur = null;
    let combobox = null;

    function majScore() {
      ecran.querySelector("[data-score]").textContent = `Score : ${session.score} / ${session.total}`;
    }

    function arreter() {
      if (lecteur) lecteur.arreter();
      if (combobox) combobox.detruire();
    }
    nettoyages.push(arreter);

    // Affiche la question en cours, ou en tire une nouvelle si elle a déjà été répondue.
    function afficherQuestion() {
      arreter();
      if (!session.courante || session.courante.correcte !== null) session.nouvelleQuestion();
      const question = session.courante;
      ecran.querySelector("[data-numero]").textContent = `Question ${question.numero}`;
      majScore();
      if (question.liste) afficherListe(question);
      else if (quiz.type === "image-qcm") afficherImage(question);
      else if (quiz.type === "audio-saisie") afficherSon(question);
      else afficherTexte(question);
    }

    function htmlChoix(question) {
      return `<div class="choix" role="group" aria-label="Propositions">
        ${question.choix
          .map((c) => `<button type="button" class="choix-bouton" data-choix="${echapper(c)}">${htmlReponse(quiz, c)}</button>`)
          .join("")}
      </div>`;
    }

    // Quiz en images : une image (ex. carte de répartition), 4 propositions.
    function afficherImage(question) {
      carte.innerHTML = `
        <h1 tabindex="-1">${echapper(L.question)}</h1>
        <a href="${echapper(question.espece.image)}" target="_blank" rel="noopener" title="Ouvrir l’image en grand">
          <img class="image-question" src="${echapper(question.espece.image)}" alt="${echapper(L.image)}">
        </a>
        <div class="zone-reponse">
          ${htmlChoix(question)}
          <div data-retour aria-live="polite"></div>
          <div class="actions" data-actions></div>
        </div>`;
      carte.querySelector("[data-choix]").focus({ preventScroll: true });
    }

    // Quiz sonore : on écoute, on choisit le nom dans la combobox.
    function afficherSon(question) {
      carte.innerHTML = `
        <h1 tabindex="-1">${echapper(L.question)}</h1>
        <div data-lecteur></div>
        <div class="zone-reponse">
          <span class="etiquette" id="etiquette-reponse">Ta réponse</span>
          <div data-combobox></div>
          <div data-retour aria-live="polite"></div>
          <div class="actions" data-actions>
            <button type="button" class="bouton bouton--grand" data-action="valider" disabled>Valider</button>
          </div>
        </div>`;

      lecteur = creerLecteur(question.son);
      carte.querySelector("[data-lecteur]").replaceWith(lecteur.element);

      combobox = window.Combobox.creer({
        options,
        placeholder: L.choisir,
        recherche: L.rechercher,
        aucun: L.aucun,
        etiquette: "etiquette-reponse",
        onChange() {
          const valider = carte.querySelector('[data-action="valider"]');
          valider.disabled = false;
          valider.focus();
        },
      });
      carte.querySelector("[data-combobox]").replaceWith(combobox.element);

      lecteur.lire();
      combobox.focus();
    }

    // Quiz de vocabulaire ou de fiches : on lit une définition ou un nom d'espèce,
    // puis on choisit parmi des propositions ou on écrit la réponse.
    function afficherTexte(question) {
      const qcm = question.mode === "qcm";
      const enonce = question.espece.definition
        ? `<blockquote class="definition">${echapper(question.espece.definition)}</blockquote>`
        : `<div class="fiche">${(quiz.afficher || ["nom"])
            .map((champ) => `<span class="fiche-${champ}">${echapper(question.espece[champ])}</span>`)
            .join("")}</div>`;
      carte.innerHTML = `
        <h1 tabindex="-1">${echapper(L.question)}</h1>
        ${enonce}
        <div class="zone-reponse">
          ${
            qcm
              ? htmlChoix(question)
              : `<label class="etiquette" for="saisie-reponse">Ta réponse</label>
                <input type="text" class="champ-texte" id="saisie-reponse" data-saisie placeholder="${echapper(L.saisie)}"
                  autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">`
          }
          <div data-retour aria-live="polite"></div>
          <div class="actions" data-actions>
            ${qcm ? "" : `<button type="button" class="bouton bouton--grand" data-action="valider-saisie" disabled>Valider</button>`}
          </div>
        </div>`;

      if (qcm) return carte.querySelector("[data-choix]").focus();
      const saisie = carte.querySelector("[data-saisie]");
      saisie.addEventListener("input", () => {
        carte.querySelector('[data-action="valider-saisie"]').disabled = !saisie.value.trim();
      });
      saisie.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        // Sans cela, la même touche Entrée « clique » ensuite sur « Question suivante »,
        // qui vient de prendre le focus, et le résultat disparaît aussitôt.
        e.preventDefault();
        validerSaisie();
      });
      saisie.focus();
    }

    // Question d'ouverture (ex. les 4 familles) : on écrit les réponses une à une ; chaque
    // bonne réponse s'ajoute à la liste sous le champ.
    function afficherListe(question) {
      const Q = quiz.questionInitiale;
      carte.innerHTML = `
        <h1 tabindex="-1">${echapper(question.texte)}</h1>
        <div class="zone-reponse">
          <label class="etiquette" for="saisie-liste">Ta réponse</label>
          <div class="saisie-ligne">
            <input type="text" class="champ-texte" id="saisie-liste" data-saisie-liste placeholder="${echapper(Q.saisie)}"
              autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
            <button type="button" class="bouton" data-action="proposer" disabled>Valider</button>
          </div>
          <p class="liste-aide" data-aide-liste aria-live="polite"></p>
          <p class="liste-compte" data-compte-liste></p>
          <ul class="liste-trouvees" data-trouvees></ul>
          <div data-retour aria-live="polite"></div>
          <div class="actions" data-actions>
            <button type="button" class="bouton bouton--contour" data-action="je-ne-sais-pas">Je ne sais pas</button>
          </div>
        </div>`;
      majListe(question);
      const saisie = carte.querySelector("[data-saisie-liste]");
      saisie.addEventListener("input", () => {
        saisie.classList.remove("champ-texte--juste", "champ-texte--faux");
        carte.querySelector('[data-action="proposer"]').disabled = !saisie.value.trim();
        carte.querySelector("[data-aide-liste]").textContent = "";
      });
      saisie.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault(); // voir afficherTexte : Entrée ne doit pas passer à la question suivante
        proposerListe();
      });
      saisie.focus();
    }

    // Réponses trouvées (vertes) ; une fois la question finie, les manquantes (rouges) à la suite.
    function majListe(question) {
      const fini = question.correcte !== null;
      const manquantes = fini ? question.attendues.filter((a) => !question.trouvees.includes(a)) : [];
      const element = (texte, juste) =>
        `<li class="liste-element liste-element--${juste ? "juste" : "manquante"}">${icone(juste ? "cercleCoche" : "cercleCroix")}<span>${echapper(texte)}</span></li>`;
      carte.querySelector("[data-trouvees]").innerHTML =
        question.trouvees.map((t) => element(t, true)).join("") + manquantes.map((t) => element(t, false)).join("");
      carte.querySelector("[data-compte-liste]").textContent =
        `${question.trouvees.length} / ${question.attendues.length} ${quiz.questionInitiale.pluriel} trouvées`;
    }

    function proposerListe() {
      const saisie = carte.querySelector("[data-saisie-liste]");
      if (!saisie || saisie.readOnly || !saisie.value.trim()) return;
      const { trouvee, deja } = session.proposer(saisie.value);
      saisie.classList.remove("champ-texte--juste", "champ-texte--faux");
      saisie.classList.add(trouvee ? "champ-texte--juste" : "champ-texte--faux");
      carte.querySelector("[data-aide-liste]").textContent = !trouvee
        ? "Raté, essaie encore."
        : deja
          ? `${trouvee} est déjà dans ta liste.`
          : `${trouvee} : bonne réponse !`;
      saisie.select(); // la prochaine réponse remplace celle-ci
      majListe(session.courante);
      if (session.courante.correcte) terminerListe(session.courante);
    }

    function terminerListe(question) {
      const Q = quiz.questionInitiale;
      const saisie = carte.querySelector("[data-saisie-liste]");
      saisie.readOnly = true;
      carte.querySelector('[data-action="proposer"]').disabled = true;
      majListe(question);
      carte.querySelector("[data-aide-liste]").textContent = "";
      carte.querySelector("[data-retour]").innerHTML = question.correcte
        ? `<div class="alerte alerte--succes">${icone("cercleCoche")}<div><strong>Bravo !</strong>Tu as trouvé les ${question.attendues.length} ${Q.pluriel}.</div></div>`
        : `<div class="alerte alerte--erreur">${icone("cercleCroix")}<div><strong>Voici les ${question.attendues.length} ${Q.pluriel}.</strong>En rouge, celles qu’il te manquait.</div></div>`;
      carte.querySelector("[data-actions]").innerHTML =
        `<button type="button" class="bouton bouton--grand" data-action="suivant">Question suivante ${icone("flecheDroite")}</button>`;
      carte.querySelector('[data-action="suivant"]').focus();
      majScore();
    }

    function afficherRetour(question) {
      const nom = `<b>${htmlReponse(quiz, question.attendu)}</b>`;
      // Accepté malgré une faute de frappe ou un accent oublié (les majuscules ne comptent pas),
      // ou, pour une plage, grâce à la marge (les plages sont en mm).
      const precision =
        question.correcte && question.exacte === false
          ? question.marge
            ? ` (accepté grâce à la marge de ± ${question.marge / 10} cm)`
            : " (vérifie l’orthographe)"
          : "";
      const infos = [
        question.espece.groupes ? `Thème : ${question.espece.groupes.map(echapper).join(", ")}` : "",
        question.espece.source ? `Source : ${echapper(question.espece.source)}` : "",
      ].filter(Boolean);
      const meta = infos.length ? `<small class="alerte-meta">${infos.join(" · ")}</small>` : "";
      carte.querySelector("[data-retour]").innerHTML = question.correcte
        ? `<div class="alerte alerte--succes">${icone("cercleCoche")}<div><strong>Bonne réponse !</strong>C’est bien : ${nom}${precision}${meta}</div></div>`
        : `<div class="alerte alerte--erreur">${icone("cercleCroix")}<div><strong>Raté !</strong>C’était : ${nom}${meta}</div></div>`;
      carte.querySelector("[data-retour]").insertAdjacentHTML("beforeend", htmlPhotos(question.espece));
      carte.querySelector("[data-actions]").innerHTML =
        `<button type="button" class="bouton bouton--grand" data-action="suivant">Question suivante ${icone("flecheDroite")}</button>`;
      carte.querySelector('[data-action="suivant"]').focus();
      majScore();
    }

    function valider() {
      if (!combobox.valeur) return;
      const question = session.repondre(combobox.valeur);
      combobox.definirEtat(question.correcte ? "succes" : "erreur");
      combobox.desactiver(true);
      afficherRetour(question);
    }

    function choisir(valeur) {
      const question = session.repondre(valeur);
      carte.querySelectorAll("[data-choix]").forEach((bouton) => {
        bouton.disabled = true;
        if (bouton.dataset.choix === question.attendu) bouton.classList.add("choix-bouton--juste");
        else if (bouton.dataset.choix === valeur) bouton.classList.add("choix-bouton--faux");
      });
      afficherRetour(question);
    }

    function validerSaisie() {
      const saisie = carte.querySelector("[data-saisie]");
      if (!saisie.value.trim() || saisie.readOnly) return;
      const question = session.repondreTexte(saisie.value);
      saisie.readOnly = true;
      saisie.classList.add(question.correcte ? "champ-texte--juste" : "champ-texte--faux");
      afficherRetour(question);
    }

    ecran.addEventListener("click", (e) => {
      const choix = e.target.closest("[data-choix]");
      if (choix && !choix.disabled) return choisir(choix.dataset.choix);
      const action = e.target.closest("[data-action]")?.dataset.action;
      if (action === "valider") valider();
      if (action === "valider-saisie") validerSaisie();
      if (action === "proposer") proposerListe();
      if (action === "je-ne-sais-pas") terminerListe(session.abandonner());
      if (action === "suivant") afficherQuestion();
      if (action === "fin") {
        session.terminer();
        location.hash = chemin(...base, "resume");
      }
    });

    afficherQuestion();
  }

  // ---------- Écran 5 : résumé ----------

  function messageScore(pourcentage) {
    if (pourcentage === 100) return "Parfait, sans aucune erreur !";
    if (pourcentage >= 80) return "Excellent travail !";
    if (pourcentage >= 50) return "Bien joué, continue comme ça.";
    return "Continue à t’entraîner, ça va venir !";
  }

  function ecranResume(base, quiz) {
    const { score, total } = session;
    const pourcentage = total ? Math.round((score / total) * 100) : 0;
    const nbEspeces = session.especes.length;

    // Bonne réponse en gras, avec en petit l'énoncé : définition, nom de l'espèce ou question d'ouverture.
    function bonneReponse(q) {
      if (q.liste) return [q.attendues.map(echapper).join(", "), q.texte];
      if (quiz.champ) return [htmlReponse(quiz, q.attendu), q.espece.nom];
      return [echapper(q.espece.nom), q.espece.definition];
    }

    function taReponse(q) {
      if (q.liste) return echapper([q.trouvees.join(", "), q.abandon ? "Je ne sais pas" : ""].filter(Boolean).join(" · ") || "—");
      return q.reponse !== null ? htmlReponse(quiz, q.reponse) : echapper(q.reponseTexte || "—");
    }

    // Première photo de l'espèce, en vignette ; les crédits sont listés sous le tableau.
    const photosAffichees = new Map();
    function vignette(espece) {
      const photo = espece && (PHOTOS.get(espece.id) || [])[0];
      if (!photo) return "";
      photosAffichees.set(espece.id, { espece, photo });
      return `<a href="${echapper(photo.lien)}" target="_blank" rel="noopener" title="${echapper(creditPhoto(photo))}"><img class="recap-photo" src="${echapper(photo.image)}" alt="" loading="lazy"></a>`;
    }

    const lignes = session.questions.map((q) => {
      const [bonne, enonce] = bonneReponse(q);
      return `
      <li class="recap-ligne${q.correcte ? " recap-ligne--juste" : ""}">
        <span class="recap-numero">${q.numero}</span>
        ${
          q.son
            ? `<button type="button" class="bouton bouton--contour bouton--icone" data-son="${echapper(q.son)}" aria-label="Réécouter le son de la question ${q.numero}">${icone("lecture", "icone--plein")}</button>`
            : q.espece && q.espece.image
              ? `<a href="${echapper(q.espece.image)}" target="_blank" rel="noopener"><img class="recap-vignette" src="${echapper(q.espece.image)}" alt="Image de la question ${q.numero}"></a>`
              : "<span></span>"
        }
        <span class="recap-bonne">${vignette(q.espece)}<span>${bonne}${enonce ? `<small class="recap-definition">${echapper(enonce)}</small>` : ""}</span></span>
        <span${q.correcte ? "" : ' class="recap-reponse--fausse"'}>${taReponse(q)}</span>
        <span class="recap-icone recap-icone--${q.correcte ? "juste" : "fausse"}" role="img" aria-label="${q.correcte ? "Juste" : "Faux"}">${icone(q.correcte ? "cercleCoche" : "cercleCroix")}</span>
      </li>`;
    });

    const ecran = afficher(`
      ${enteteDePage("Résumé du quiz", `${quiz.nom} · ${nbEspeces} ${quiz.libelles.pluriel} ${accord(quiz, "sélectionnés", "sélectionnées")}`)}
      <div class="score">
        <div class="score-valeur">${score}<small> / ${total}</small></div>
        <div class="score-texte">
          <strong>${total ? `${pourcentage} % de bonnes réponses` : "Aucune question répondue"}</strong>
          <span>${total ? messageScore(pourcentage) : "Lance une partie pour voir ton score ici."}</span>
        </div>
        <div class="actions">
          <button type="button" class="bouton" data-action="rejouer">${icone("rejouer")} Rejouer avec la même sélection</button>
          <button type="button" class="bouton bouton--contour" data-action="modifier">Modifier la sélection</button>
          <a class="bouton bouton--fantome" href="#/">Accueil</a>
        </div>
      </div>
      ${
        total
          ? `<ol class="recap${quiz.type === "image-qcm" ? " recap--images" : ""}">
              <li class="recap-ligne recap-entete" aria-hidden="true"><span>N°</span><span></span><span>Bonne réponse</span><span>Ta réponse</span><span></span></li>
              ${lignes.join("")}
            </ol>`
          : ""
      }
      ${
        photosAffichees.size
          ? `<details class="credits">
              <summary>Crédits des photos</summary>
              <ul>${[...photosAffichees.values()]
                .map(({ espece, photo }) => `<li>${echapper(espece.nom)} : <a href="${echapper(photo.lien)}" target="_blank" rel="noopener">${echapper(creditPhoto(photo))}</a></li>`)
                .join("")}</ul>
            </details>`
          : ""
      }`);

    brancherBoutonsSon(ecran);

    ecran.addEventListener("click", (e) => {
      const action = e.target.closest("[data-action]")?.dataset.action;
      if (action === "rejouer") {
        session = new window.SessionQuiz(quiz, session.especes, session.options);
        location.hash = chemin(...base, "jeu");
      }
      if (action === "modifier") location.hash = chemin(...base);
    });
  }

  // ---------- Écran 6 : cartes de révision ----------

  // Recto (ce que montre la question du quiz) et verso (la réponse) d'une carte.
  function facesRevision(quiz, espece) {
    const titre = (html) => `<span class="revision-titre">${html}</span>`;
    const rappel = (texte) => `<span class="revision-rappel">${echapper(texte)}</span>`;
    if (quiz.type === "audio-saisie") {
      return { recto: "<div data-lecteur-revision></div>", verso: titre(echapper(espece.nom)) };
    }
    if (quiz.type === "image-qcm") {
      return {
        recto: `<img class="revision-image" src="${echapper(espece.image)}" alt="${echapper(quiz.libelles.image)}">`,
        verso: titre(echapper(espece.nom)),
      };
    }
    if (quiz.type === "vocabulaire") {
      return {
        recto: titre(echapper(espece.nom)),
        verso: `${rappel(espece.nom)}<p class="revision-definition">${echapper(espece.definition)}</p>`,
      };
    }
    return {
      recto: (quiz.afficher || ["nom"])
        .map((champ) => `<span class="fiche-${champ}">${echapper(espece[champ])}</span>`)
        .join(""),
      verso: `${rappel(espece.nom)}${titre(htmlReponse(quiz, espece[quiz.champ]))}`,
    };
  }

  function ecranRevision(base, quiz) {
    const total = revision.especes.length;
    const ecran = afficher(
      `
      <div class="jeu-entete">
        <div class="jeu-compteurs">
          <span class="numero">Révision</span>
          <span class="badge badge--accent" data-compte-revision></span>
        </div>
        <a class="bouton bouton--contour bouton--petit" href="${chemin(...base)}">Terminer la révision</a>
      </div>
      <div class="revision-zone${quiz.type === "image-qcm" ? " revision-zone--large" : ""}" data-revision></div>`,
      { focusTitre: false }
    );
    const zone = ecran.querySelector("[data-revision]");
    let lecteur = null;

    function arreterSon() {
      if (lecteur) lecteur.arreter();
      lecteur = null;
    }
    nettoyages.push(arreterSon);

    function afficherCarte() {
      arreterSon();
      const espece = revision.courante;
      const nbConnues = revision.nbConnues;
      ecran.querySelector("[data-compte-revision]").textContent =
        `À revoir : ${revision.pile.length} · Connues : ${nbConnues} / ${total}`;
      if (!espece) return afficherFin();

      const { recto, verso } = facesRevision(quiz, espece);
      zone.innerHTML = `
        <div class="revision-carte" data-carte role="button" tabindex="0" aria-label="Retourner la carte">
          <div class="revision-interieur">
            <div class="revision-face revision-recto">
              <span class="revision-etiquette">${echapper(quiz.libelles.revision || quiz.libelles.question)}</span>
              ${recto}
            </div>
            <div class="revision-face revision-verso" aria-hidden="true">
              <span class="revision-etiquette">Réponse</span>
              ${verso}
              ${htmlPhotos(espece)}
            </div>
          </div>
        </div>
        <p class="revision-aide">Touche la carte pour la retourner.</p>
        <div class="actions revision-actions" data-actions-revision hidden>
          <button type="button" class="bouton bouton--contour bouton--grand" data-action="a-revoir">${icone("rejouer")} Encore en révision</button>
          <button type="button" class="bouton bouton--grand" data-action="connue">${icone("coche")} Je connais</button>
        </div>
        ${
          nbConnues
            ? `<div class="revision-remettre">
                <button type="button" class="bouton bouton--fantome bouton--petit" data-action="remettre">
                  Remettre ${nbConnues > 1 ? `les ${nbConnues} cartes connues` : "la carte connue"} dans le paquet
                </button>
              </div>`
            : ""
        }`;

      if (quiz.type === "audio-saisie") {
        lecteur = creerLecteur(auHasard(espece.sons));
        zone.querySelector("[data-lecteur-revision]").replaceWith(lecteur.element);
        lecteur.lire();
      }
      zone.querySelector("[data-carte]").focus({ preventScroll: true });
    }

    function retourner() {
      const carte = zone.querySelector("[data-carte]");
      const retournee = carte.classList.toggle("revision-carte--retournee");
      carte.querySelector(".revision-recto").setAttribute("aria-hidden", String(retournee));
      carte.querySelector(".revision-verso").setAttribute("aria-hidden", String(!retournee));
      zone.querySelector("[data-actions-revision]").hidden = false;
    }

    function afficherFin() {
      zone.innerHTML = `
        <div class="carte-jeu revision-fin">
          <span class="revision-fin-icone">${icone("cercleCoche")}</span>
          <h1 tabindex="-1">Bravo !</h1>
          <p>Tu connais ${total > 1 ? `les ${total} cartes` : "la carte"} de ta sélection.</p>
          <div class="actions">
            <button type="button" class="bouton" data-action="remettre">${icone("rejouer")} Remettre toutes les cartes</button>
            <a class="bouton bouton--contour" href="${chemin(...base)}">Retour à la sélection</a>
          </div>
        </div>`;
      zone.querySelector("h1").focus({ preventScroll: true });
    }

    zone.addEventListener("click", (e) => {
      const action = e.target.closest("[data-action]")?.dataset.action;
      if (action === "connue") revision.connue();
      if (action === "a-revoir") revision.aRevoir();
      if (action === "remettre") revision.remettre();
      if (action) return afficherCarte();
      // Le lecteur du chant se manipule sans retourner la carte.
      if (e.target.closest(".lecteur, a")) return; // ni les liens des photos
      if (e.target.closest("[data-carte]")) retourner();
    });

    zone.addEventListener("keydown", (e) => {
      if (!e.target.matches("[data-carte]") || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      retourner();
    });

    afficherCarte();
  }

  window.addEventListener("hashchange", rendre);
  rendre();
})();
