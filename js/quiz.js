// Moteur de quiz : tirage des questions, réponses et score, et paquets de cartes de révision.
// Indépendant de l'affichage pour servir à tous les quiz (sons, vocabulaire…).

(function () {
  const { melanger, auHasard, normaliser, distanceEdition, stockage } = window.Outils;
  const NB_CHOIX = 4;
  // Écart minimal (somme des écarts des deux bornes) entre deux plages proposées ensemble,
  // pour qu'une seule soit clairement la bonne (pas 245–300 contre 250–300).
  const ECART_MIN_PLAGES = 40;

  // Accents, majuscules et tirets ignorés ; une faute de frappe tolérée par mot long
  // (« Miotis mistacinus » est accepté pour « Myotis mystacinus »).
  function correspond(texte, attendu) {
    const donne = normaliser(texte);
    const juste = normaliser(attendu);
    if (donne === juste || (juste.length >= 6 && distanceEdition(donne, juste) <= 1)) return true;
    const motsDonnes = donne.split(" ");
    const motsJustes = juste.split(" ");
    return (
      motsJustes.length > 1 &&
      motsJustes.length === motsDonnes.length &&
      motsJustes.every((mot, i) => mot === motsDonnes[i] || (mot.length >= 6 && distanceEdition(motsDonnes[i], mot) <= 1))
    );
  }

  // « 240 à 290 », « 240-290 » -> [240, 290] ; « 200 » -> [200]. Les plages sont en mm :
  // une réponse écrite en centimètres (« 24 à 29 cm ») est convertie.
  function lireNombres(texte) {
    const facteur = /cm/i.test(texte) ? 10 : 1;
    return (String(texte).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => Math.round(parseFloat(n.replace(",", ".")) * facteur));
  }

  function bornes(nombres) {
    return [Math.min(...nombres), Math.max(...nombres)];
  }

  function ecartPlages(a, b) {
    const [minA, maxA] = bornes(lireNombres(a));
    const [minB, maxB] = bornes(lireNombres(b));
    return Math.abs(minA - minB) + Math.abs(maxA - maxB);
  }

  class SessionQuiz {
    // options.mode : id d'un des « modes » du quiz (ex. "qcm", "saisie", "melange") ;
    // options.toutes : toutes les entrées du quiz, où piocher les mauvaises propositions.
    constructor(quiz, especes, options = {}) {
      this.quiz = quiz;
      this.especes = especes;
      this.options = options;
      this.questions = []; // questions déjà répondues, dans l'ordre
      this.courante = null;
      this.terminee = false;
      this.sac = [];
      this.derniere = null;
    }

    // Texte de la bonne réponse : le nom, ou le champ demandé par le quiz (nom latin, famille…).
    reponseDe(espece) {
      return this.quiz.champ ? espece[this.quiz.champ] : espece.nom;
    }

    // Tirage « sac mélangé » : chaque espèce sort une fois par tour, dans un ordre
    // aléatoire, puis le sac est re-mélangé. Jamais deux fois la même d'affilée.
    tirerEspece() {
      if (this.sac.length === 0) {
        this.sac = melanger(this.especes);
        const fin = this.sac.length - 1;
        if (fin > 0 && this.sac[fin] === this.derniere) {
          [this.sac[0], this.sac[fin]] = [this.sac[fin], this.sac[0]];
        }
      }
      return this.sac.pop();
    }

    // La bonne réponse et des leurres, pris d'abord parmi les entrées qui partagent un thème.
    // Deux entrées peuvent avoir la même réponse (même famille) : chaque texte n'est proposé qu'une fois.
    tirerChoix(espece, nombre) {
      const autres = (this.options.toutes || this.especes).filter((e) => e.id !== espece.id);
      const themes = espece.groupes || [espece.groupe];
      const proches = autres.filter((e) => (e.groupes || [e.groupe]).some((g) => themes.includes(g)));
      const lointaines = autres.filter((e) => !proches.includes(e));
      const candidats = melanger(proches).concat(melanger(lointaines)).map((e) => this.reponseDe(e));
      const choix = [this.reponseDe(espece)];
      const assezDifferent = (valeur) => !this.quiz.plage || choix.every((c) => ecartPlages(c, valeur) >= ECART_MIN_PLAGES);
      for (const valeur of candidats) {
        if (choix.length < nombre && !choix.includes(valeur) && assezDifferent(valeur)) choix.push(valeur);
      }
      // Pas assez de plages bien distinctes : on complète avec les plus proches.
      for (const valeur of candidats) {
        if (choix.length < nombre && !choix.includes(valeur)) choix.push(valeur);
      }
      return melanger(choix);
    }

    // Type de la prochaine question (« qcm », « saisie » ou aucun) et ses réglages.
    modeQuestion() {
      const id = this.options.mode === "melange" ? auHasard(["qcm", "saisie"]) : this.options.mode;
      if (!id) return { type: null };
      const mode = (this.quiz.modes || []).find((m) => m.id === id) || { id };
      return { type: mode.type || mode.id, choix: mode.choix || NB_CHOIX, marge: mode.marge || 0 };
    }

    nouvelleQuestion() {
      if (this.quiz.questionInitiale && this.questions.length === 0) {
        this.courante = this.questionListe();
        return this.courante;
      }
      const espece = this.tirerEspece();
      const mode = this.modeQuestion();
      this.derniere = espece;
      this.courante = {
        numero: this.questions.length + 1,
        espece,
        attendu: this.reponseDe(espece),
        son: espece.sons ? auHasard(espece.sons) : null,
        mode: mode.type,
        marge: mode.marge,
        choix: mode.type === "qcm" ? this.tirerChoix(espece, mode.choix) : null,
        reponse: null, // texte choisi (liste ou propositions)
        reponseTexte: null, // réponse écrite
        correcte: null,
        exacte: null, // réponse écrite juste sans faute ni marge
      };
      return this.courante;
    }

    // Question d'ouverture (ex. « Quelles sont les 4 familles… ? ») : toutes les réponses
    // différentes du quiz, à écrire une à une.
    questionListe() {
      const toutes = this.options.toutes || this.especes;
      return {
        numero: 1,
        liste: true,
        texte: this.quiz.questionInitiale.texte,
        attendues: [...new Set(toutes.map((e) => this.reponseDe(e)))].sort((a, b) => a.localeCompare(b, "fr")),
        trouvees: [],
        abandon: false,
        correcte: null,
      };
    }

    // Une réponse de la question d'ouverture. La forme latine des familles
    // (« Vespertilionidae » pour « Vespertilionidés ») est aussi acceptée.
    proposer(texte) {
      const question = this.courante;
      if (!question || !question.liste || question.correcte !== null) return { trouvee: null };
      const trouvee = question.attendues.find((a) => [a, a.replace(/idés$/, "idae")].some((f) => correspond(texte, f)));
      if (!trouvee) return { trouvee: null };
      if (question.trouvees.includes(trouvee)) return { trouvee, deja: true };
      question.trouvees.push(trouvee);
      if (question.trouvees.length === question.attendues.length) {
        question.correcte = true;
        this.questions.push(question);
      }
      return { trouvee, deja: false };
    }

    // « Je ne sais pas » : la question d'ouverture est comptée fausse.
    abandonner() {
      const question = this.courante;
      if (!question || !question.liste || question.correcte !== null) return question;
      question.abandon = true;
      question.correcte = false;
      this.questions.push(question);
      return question;
    }

    repondre(valeur) {
      const question = this.courante;
      if (!question || question.correcte !== null) return question;
      question.reponse = valeur;
      question.correcte = valeur === question.attendu;
      this.questions.push(question);
      return question;
    }

    repondreTexte(texte) {
      const question = this.courante;
      if (!question || question.correcte !== null) return question;
      question.reponseTexte = texte.trim();
      if (this.quiz.plage) {
        // Deux nombres pour une plage, un seul suffit pour une valeur unique (« 200 »).
        const [min, max] = bornes(lireNombres(question.attendu));
        const donnes = lireNombres(texte);
        const lisible = donnes.length === 2 || (donnes.length === 1 && min === max);
        const [bas, haut] = lisible ? bornes(donnes) : [NaN, NaN];
        question.correcte = Math.abs(bas - min) <= question.marge && Math.abs(haut - max) <= question.marge;
        question.exacte = bas === min && haut === max;
      } else {
        question.correcte = correspond(texte, question.attendu);
        question.exacte = question.reponseTexte.toLowerCase() === question.attendu.toLowerCase();
      }
      this.questions.push(question);
      return question;
    }

    terminer() {
      this.terminee = true;
      this.courante = null;
    }

    get score() {
      return this.questions.filter((q) => q.correcte).length;
    }

    get total() {
      return this.questions.length;
    }
  }

  // Paquet de cartes de révision : « Je connais » retire la carte (mémorisé dans le
  // navigateur, par quiz), « Encore en révision » la remet en fin de paquet.
  class PaquetRevision {
    constructor(quiz, especes) {
      this.quiz = quiz;
      this.especes = especes;
      this.cle = "quiz-nature:connues:" + quiz.id;
      this.connues = new Set(stockage.lire(this.cle, []));
      this.rebattre();
    }

    // Paquet mélangé des cartes pas encore connues.
    rebattre() {
      this.pile = melanger(this.especes.filter((e) => !this.connues.has(e.id)));
    }

    get courante() {
      return this.pile[0] || null;
    }

    get nbConnues() {
      return this.especes.filter((e) => this.connues.has(e.id)).length;
    }

    connue() {
      const espece = this.pile.shift();
      if (!espece) return;
      this.connues.add(espece.id);
      stockage.ecrire(this.cle, [...this.connues]);
    }

    aRevoir() {
      if (this.pile.length) this.pile.push(this.pile.shift());
    }

    // Remet dans le paquet les cartes connues de la sélection (les autres restent connues).
    remettre() {
      this.especes.forEach((e) => this.connues.delete(e.id));
      stockage.ecrire(this.cle, [...this.connues]);
      this.rebattre();
    }
  }

  window.SessionQuiz = SessionQuiz;
  window.PaquetRevision = PaquetRevision;
})();
