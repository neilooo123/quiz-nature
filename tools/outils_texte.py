"""Fonctions partagées par les scripts de préparation des données."""

import json
import re
import unicodedata


def nfc(texte):
    return unicodedata.normalize("NFC", texte)


def slugifier(texte):
    texte = texte.replace("œ", "oe").replace("Œ", "oe").replace("æ", "ae").replace("Æ", "ae")
    texte = unicodedata.normalize("NFD", texte)
    texte = "".join(c for c in texte if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", texte.lower()).strip("-")


def cle_tri(texte):
    return slugifier(texte).replace("-", " ")


# Mots ignorés pour former le groupe : « Grand Tétras » est rangé avec les « Tétras ».
MOTS_IGNORES_GROUPE = {"grand", "grande", "petit", "petite"}


def groupe_de(nom):
    """Premier mot du nom (« Murin » pour « Murin de Natterer » et « Grand murin »)."""
    mots = nom.split(" ")
    mot = mots[1] if len(mots) > 1 and mots[0].lower() in MOTS_IGNORES_GROUPE else mots[0]
    return mot[:1].upper() + mot[1:]


def lire_donnees(fichier):
    """Relit la liste écrite par ecrire_donnees (ou une liste vide si le fichier n'existe pas)."""
    if not fichier.is_file():
        return []
    texte = fichier.read_text(encoding="utf-8")
    return json.loads(texte[texte.index("= [") + 2 : texte.rindex("]") + 1])


def ecrire_donnees(fichier, cle, elements, script):
    """Écrit window.QUIZ_DONNEES[cle] = [...] avec un élément par ligne."""
    lignes = [json.dumps(e, ensure_ascii=False) for e in elements]
    fichier.parent.mkdir(parents=True, exist_ok=True)
    fichier.write_text(
        f"// Fichier généré par {script} : ne pas modifier à la main.\n"
        "window.QUIZ_DONNEES = window.QUIZ_DONNEES || {};\n"
        f'window.QUIZ_DONNEES["{cle}"] = [\n  ' + ",\n  ".join(lignes) + "\n];\n",
        encoding="utf-8",
    )
