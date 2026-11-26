"""Prépare les fiches des quiz « Noms latins », « Familles » et « Envergure » des chiroptères.

Lit le tableau « sources chiroptère/Leschirosformes.ods » (une ligne par espèce,
colonnes « Nom Vernaculaire », « Nom latin », « Famille », « Taille Envergure(mm) »),
corrige l'orthographe et écrit la liste dans data/chiropteres-fiches.js.
Le fichier .ods est lu directement : pas besoin de l'exporter, ni d'installer quoi que ce soit.

Utilisation (depuis la racine du projet) :
    python tools/generer-fiches-chiros.py
"""

import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

from outils_texte import cle_tri, ecrire_donnees, groupe_de, nfc, slugifier

RACINE = Path(__file__).resolve().parent.parent
FICHIER_SOURCE = RACINE / "sources chiroptère" / "Leschirosformes.ods"
FICHIER_DONNEES = RACINE / "data" / "chiropteres-fiches.js"
CLE_DONNEES = "chiropteres-fiches"

# Colonne du tableau -> champ des données.
COLONNES = {
    "Nom Vernaculaire": "nom",
    "Nom latin": "latin",
    "Famille": "famille",
    "Taille Envergure(mm)": "envergure",
}

# Nom du tableau -> nom affiché, quand il est mal orthographié.
CORRECTIONS_NOMS = {
    "Barbastelle d’europe": "Barbastelle d’Europe",
    "Minioptère de schreibers": "Minioptère de Schreibers",
    "Murin d’alcathoé": "Murin d’Alcathoé",
    "Murin D’escalera": "Murin d’Escalera",
    "Murin de capaccini": "Murin de Capaccini",
}
CORRECTIONS_LATIN = {
    "Myotis bradtii": "Myotis brandtii",
    "Myots dasycneme": "Myotis dasycneme",
    "Myotis nustral": "Myotis nustrale",
}
# Nom affiché -> nom latin, quand le tableau ne donne que le genre (« Myotis »).
LATIN_INCOMPLET = {
    "Murin d’Alcathoé": "Myotis alcathoe",
}

ODS = "{urn:oasis:names:tc:opendocument:xmlns:table:1.0}"
TEXTE = "{urn:oasis:names:tc:opendocument:xmlns:text:1.0}"


def lire_ods(fichier):
    """Lignes de la première feuille, sous forme de listes de textes."""
    with zipfile.ZipFile(fichier) as archive:
        racine = ET.fromstring(archive.read("content.xml"))
    feuille = next(racine.iter(ODS + "table"))
    lignes = []
    for ligne in feuille.iter(ODS + "table-row"):
        valeurs = []
        for cellule in ligne:
            if cellule.tag not in (ODS + "table-cell", ODS + "covered-table-cell"):
                continue
            texte = " ".join("".join(p.itertext()) for p in cellule.iter(TEXTE + "p"))
            # Les cellules vides en fin de ligne sont « répétées » des milliers de fois.
            valeurs.extend([texte] * min(int(cellule.get(ODS + "number-columns-repeated", "1")), 50))
        if any(v.strip() for v in valeurs):
            lignes.append(valeurs)
    return lignes


def propre(texte):
    return re.sub(r"\s+", " ", nfc(texte)).strip().replace("'", "’")


def plage(texte):
    """« 305 à 342  » -> « 305 à 342 » ; « 200 » reste « 200 »."""
    nombres = re.findall(r"\d+(?:[.,]\d+)?", texte)
    if not 1 <= len(nombres) <= 2:
        raise ValueError(f"envergure illisible : {texte!r}")
    return " à ".join(nombres)


def main():
    sys.stdout.reconfigure(errors="replace")
    if not FICHIER_SOURCE.is_file():
        sys.exit(f"Fichier introuvable : {FICHIER_SOURCE}")

    entete, *lignes = lire_ods(FICHIER_SOURCE)
    entete = [propre(t) for t in entete]
    positions = {}
    for colonne, champ in COLONNES.items():
        if colonne not in entete:
            sys.exit(f"Colonne « {colonne} » introuvable dans {FICHIER_SOURCE.name}")
        positions[champ] = entete.index(colonne)

    especes = []
    for ligne in lignes:
        valeurs = {champ: propre(ligne[i]) if i < len(ligne) else "" for champ, i in positions.items()}
        if not all(valeurs.values()):
            print(f"  ignoré (case vide) : {valeurs['nom'] or ligne}")
            continue
        nom = CORRECTIONS_NOMS.get(valeurs["nom"], valeurs["nom"])
        latin = CORRECTIONS_LATIN.get(valeurs["latin"], valeurs["latin"])
        if " " not in latin:
            if nom not in LATIN_INCOMPLET:
                print(f"  ignoré (nom latin incomplet : {latin}) : {nom}")
                continue
            latin = LATIN_INCOMPLET[nom]
        latin = latin[:1].upper() + latin[1:].lower()
        especes.append(
            {
                "id": slugifier(nom),
                "nom": nom,
                "groupe": groupe_de(nom),
                "latin": latin,
                "famille": valeurs["famille"],
                "envergure": plage(valeurs["envergure"]),
            }
        )

    especes.sort(key=lambda e: cle_tri(e["nom"]))
    ecrire_donnees(FICHIER_DONNEES, CLE_DONNEES, especes, "tools/generer-fiches-chiros.py")
    familles = sorted({e["famille"] for e in especes}, key=cle_tri)
    print(f"{len(especes)} espèces écrites dans {FICHIER_DONNEES.relative_to(RACINE)}")
    print(f"  familles : {', '.join(familles)}")


if __name__ == "__main__":
    main()
