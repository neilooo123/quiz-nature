// Catalogue des taxons et de leurs quiz.
// Un taxon contient des « quiz » et/ou des sous-groupes (« groupes », ex. Mammifères >
// Chiroptères), qui contiennent à leur tour des quiz.
// Pour ajouter un quiz : ajouter une entrée dans « quiz » et charger son fichier
// de données dans index.html (window.QUIZ_DONNEES[<donnees>]). L'id d'un quiz doit
// être unique dans tout le catalogue (il sert à mémoriser la sélection).
// « source » est affichée en bas de page sur les écrans du quiz ; « {sources} » y est
// remplacé par la liste des sources trouvées dans les données (champ « source »).
//
// Types de quiz :
//   "audio-saisie" : on écoute un son et on choisit le nom dans une combobox.
//   "vocabulaire"  : on lit une définition et on retrouve le mot, parmi 4 propositions
//                    ou en l'écrivant (« modes » proposés avant de commencer).
//   "image-qcm"    : on regarde une image (carte de répartition…) et on choisit
//                    le nom parmi 4 propositions.
//   "fiche"        : on lit le nom d'une espèce (champs « afficher ») et on retrouve un
//                    autre champ de sa fiche (« champ » : nom latin, famille…).
//                    « plage » : la réponse est une plage de nombres (« 240 à 290 »), en
//                    « unite » ; les mauvaises propositions en sont assez différentes.
//                    « italique » : réponses en italique (noms latins).
//                    « questionInitiale » : question posée en premier à chaque partie, où
//                    l'on écrit une à une toutes les valeurs différentes du champ.
//
// « modes » : types de questions proposés avant de commencer. « type » vaut "qcm" ou
// "saisie" (par défaut, l'id du mode) ; « choix » : nombre de propositions (4 par
// défaut) ; « marge » : écart toléré sur une plage écrite.

const LIBELLES_CHAUVES_SOURIS = { singulier: "chauve-souris", pluriel: "chauves-souris", feminin: true };
const SOURCE_FICHES_CHIROS =
  "Source des données : site du Conservatoire d’espaces naturels, Plan national d’actions Chiroptères.";

window.CATALOGUE = [
  {
    id: "ornithologie",
    nom: "Ornithologie",
    description: "Les oiseaux : chants, cris et identification.",
    icone: "oiseau",
    quiz: [
      {
        id: "cris-oiseaux",
        nom: "Cris oiseaux",
        description: "Écoute un chant ou un cri et retrouve l’oiseau.",
        type: "audio-saisie",
        donnees: "oiseaux-chants",
        icone: "casque",
        source: "Données récupérées par des élèves de la licence EDEN.",
        libelles: {
          singulier: "oiseau",
          pluriel: "oiseaux",
          question: "Quel est cet oiseau ?",
          choisir: "Choisir un oiseau…",
          rechercher: "Rechercher un oiseau…",
          aucun: "Aucun oiseau trouvé.",
        },
      },
    ],
  },
  {
    id: "vocabulaire",
    nom: "Vocabulaire",
    description: "Les mots des naturalistes et leurs définitions.",
    icone: "livre",
    quiz: [
      {
        id: "vocabulaire-nature",
        nom: "Vocabulaire nature",
        description: "Lis la définition et retrouve le mot.",
        type: "vocabulaire",
        donnees: "vocabulaire",
        icone: "livre",
        source: "Les sources des définitions viennent de divers endroits : {sources}.",
        modes: [
          { id: "qcm", nom: "4 propositions" },
          { id: "saisie", nom: "Écrire le mot" },
          { id: "melange", nom: "Les deux" },
        ],
        libelles: {
          singulier: "mot",
          pluriel: "mots",
          question: "Quel est ce mot ?",
          revision: "Que veut dire ce mot ?", // recto des cartes de révision (sinon : « question »)
          saisie: "Écris le mot…",
        },
      },
    ],
  },
  {
    id: "mammiferes",
    nom: "Mammifères",
    description: "Chauves-souris et autres mammifères de France.",
    icone: "patte",
    groupes: [
      {
        id: "chiropteres",
        nom: "Chiroptères",
        description: "Les chauves-souris.",
        icone: "chauveSouris",
        quiz: [
          {
            id: "chiropteres-repartition",
            nom: "Répartition France métropolitaine",
            description: "Observe la carte de répartition et retrouve la chauve-souris.",
            type: "image-qcm",
            mode: "qcm",
            donnees: "chiropteres-repartition",
            icone: "carte",
            source:
              "Source des cartes : site web des CEN (Conservatoires d’espaces naturels), PNAC (Plan national d’actions Chiroptères).",
            libelles: {
              ...LIBELLES_CHAUVES_SOURIS,
              question: "Quelle chauve-souris a cette répartition ?",
              image: "Carte de répartition en France de l’espèce à trouver",
            },
          },
          {
            id: "chiropteres-latin",
            nom: "Noms latins",
            description: "Lis le nom français et retrouve le nom latin.",
            type: "fiche",
            donnees: "chiropteres-fiches",
            champ: "latin",
            italique: true,
            icone: "langues",
            source: SOURCE_FICHES_CHIROS,
            modes: [
              { id: "qcm", nom: "4 propositions" },
              { id: "saisie", nom: "Écrire le nom latin" },
            ],
            libelles: {
              ...LIBELLES_CHAUVES_SOURIS,
              question: "Quel est le nom latin de cette chauve-souris ?",
              saisie: "Écris le nom latin…",
            },
          },
          {
            id: "chiropteres-familles",
            nom: "Familles",
            description: "Cite les 4 familles, puis retrouve la famille de chaque chauve-souris.",
            type: "fiche",
            mode: "qcm",
            donnees: "chiropteres-fiches",
            champ: "famille",
            icone: "arborescence",
            source: SOURCE_FICHES_CHIROS,
            questionInitiale: {
              texte: "Quelles sont les 4 familles de chiroptères en France métropolitaine ?",
              saisie: "Écris le nom d’une famille…",
              pluriel: "familles",
            },
            libelles: {
              ...LIBELLES_CHAUVES_SOURIS,
              question: "À quelle famille appartient cette chauve-souris ?",
            },
          },
          {
            id: "chiropteres-envergure",
            nom: "Envergure",
            description: "Retrouve l’envergure de chaque chauve-souris.",
            type: "fiche",
            donnees: "chiropteres-fiches",
            champ: "envergure",
            afficher: ["nom", "latin"],
            plage: true,
            unite: "mm",
            icone: "regle",
            source: SOURCE_FICHES_CHIROS,
            modes: [
              { id: "qcm", nom: "4 propositions" },
              { id: "qcm-2", nom: "2 propositions", type: "qcm", choix: 2 },
              { id: "saisie-marge", nom: "Écrire (± 5 cm)", type: "saisie", marge: 50 },
              { id: "saisie", nom: "Écrire (exact)" },
            ],
            libelles: {
              ...LIBELLES_CHAUVES_SOURIS,
              question: "Quelle est l’envergure de cette chauve-souris ?",
              saisie: "Par ex. 240 à 290 (en mm)",
            },
          },
        ],
      },
    ],
  },
  {
    id: "lepidopteres",
    nom: "Lépidoptères",
    description: "Papillons de jour et de nuit.",
    icone: "papillon",
    quiz: [],
  },
];
