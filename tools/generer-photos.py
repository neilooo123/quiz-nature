"""Récupère 2 photos par espèce sur iNaturalist (oiseaux et chiroptères).

1. Chaque espèce est retrouvée sur iNaturalist : par son nom français pour les oiseaux,
   par son nom latin pour les chiroptères. Le résultat est noté dans
   tools/photos-taxons.json (« a_verifier » : le nom français ne correspond pas exactement).
   On peut y corriger « taxon » à la main (numéro de l'espèce sur iNaturalist) : le script
   garde ce qui est déjà noté.
2. Pour chaque espèce, 2 photos d'observations validées (« qualité recherche »), sous licence
   CC0, CC BY ou CC BY-NC, les plus mises en favori, de 2 photographes différents si possible.
   On préfère les adultes photographiés en Europe. Une photo à écarter se met dans
   « photos_exclues » (son numéro, visible dans son lien) : relancer le script la remplace.
3. Les photos sont réduites dans media/photos/ ; la liste, avec l'auteur et la licence de
   chaque photo, est écrite dans data/photos-especes.js.

Nécessite Pillow (python -m pip install pillow). Utilisation (depuis la racine du projet) :
    python tools/generer-photos.py            espèces et photos manquantes
    python tools/generer-photos.py --taxons   seulement l'étape 1
    python tools/generer-photos.py --refaire  re-télécharge toutes les photos
"""

import hashlib
import io
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

from outils_texte import ecrire_donnees, lire_donnees, slugifier

RACINE = Path(__file__).resolve().parent.parent
FICHIER_TAXONS = Path(__file__).resolve().parent / "photos-taxons.json"
FICHIER_DONNEES = RACINE / "data" / "photos-especes.js"
DOSSIER_MEDIA = RACINE / "media" / "photos"
CLE_DONNEES = "photos"

API = "https://api.inaturalist.org/v1/"
ENTETES = {"User-Agent": "quiz-nature (https://neilooo123.github.io/quiz-nature/)"}
PAUSE_API = 1.1  # iNaturalist demande au plus une requête par seconde environ
LICENCES = ["cc0", "cc-by", "cc-by-nc"]
NB_PHOTOS = 2
TAILLE_MAX = 500  # côté le plus long, en pixels
AVES, CHIROPTERA = 3, 40268  # groupes iNaturalist où chercher
EUROPE = 97391
ADULTE = {"term_id": 1, "term_value_id": 2}

# Espèces à illustrer : fichier de données, groupe iNaturalist, champ utilisé pour la recherche.
SOURCES = [
    (RACINE / "data" / "oiseaux-chants.js", AVES, "nom"),
    (RACINE / "data" / "chiropteres-fiches.js", CHIROPTERA, "latin"),
]


def appeler(chemin, **parametres):
    """Requête à l'API iNaturalist, avec une pause et quelques nouvelles tentatives."""
    url = API + chemin + "?" + urllib.parse.urlencode(parametres)
    for essai in range(4):
        time.sleep(PAUSE_API * (1 + 4 * essai))
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=ENTETES), timeout=30) as reponse:
                return json.load(reponse)
        except OSError as erreur:
            print(f"    nouvelle tentative ({erreur})")
    raise RuntimeError(f"iNaturalist ne répond pas : {url}")


def chercher_taxon(espece, groupe, champ):
    """Espèce iNaturalist correspondant au nom (français ou latin) de l'espèce du quiz."""
    terme = espece[champ].replace("’", "'")
    resultats = appeler("taxa", q=terme, taxon_id=groupe, locale="fr", is_active="true", per_page=10)["results"]
    especes = [t for t in resultats if t["rank"] == "species"]
    if not especes:
        return None
    cible = slugifier(terme)
    noms = lambda t: {slugifier(t.get("preferred_common_name") or ""), slugifier(t.get("matched_term") or ""), slugifier(t["name"])}
    exact = next((t for t in especes if cible in noms(t)), None)
    taxon = exact or especes[0]
    return {
        "nom": espece["nom"],
        "taxon": taxon["id"],
        "nom_inat": taxon["name"],
        "nom_fr_inat": taxon.get("preferred_common_name") or "",
        "a_verifier": exact is None,
        "photos_exclues": [],
    }


def choisir_photos(fiche):
    """Les meilleures photos : d'abord adultes en Europe, puis en élargissant si besoin."""
    choisies, photographes = [], set()
    exclues = set(fiche.get("photos_exclues", []))
    for filtres in ({"place_id": EUROPE, **ADULTE}, {"place_id": EUROPE}, {}):
        observations = appeler(
            "observations",
            taxon_id=fiche["taxon"],
            quality_grade="research",
            photo_license=",".join(LICENCES),
            order_by="votes",
            order="desc",
            per_page=30,
            **filtres,
        )["results"]
        # Deux passages : d'abord un photographe différent par photo, puis n'importe lesquelles.
        for differents in (True, False):
            for observation in observations:
                if len(choisies) == NB_PHOTOS:
                    return choisies
                photo = next((p for p in observation["photos"] if p["license_code"] in LICENCES), None)
                if not photo or photo["id"] in exclues or any(c["id"] == photo["id"] for c in choisies):
                    continue
                auteur = observation["user"].get("name") or observation["user"]["login"]
                if differents and auteur in photographes:
                    continue
                photographes.add(auteur)
                choisies.append({"id": photo["id"], "url": photo["url"], "auteur": auteur, "licence": photo["license_code"]})
    return choisies


def nom_licence(code):
    return code.upper().replace("CC-", "CC ")  # « cc-by-nc » -> « CC BY-NC »


def nom_fichier(espece_id, photo_id):
    """Nom neutre (il ne donne pas la réponse) et propre à chaque photo : une photo remplacée
    change d'adresse, le navigateur ne peut donc pas montrer l'ancienne restée en cache."""
    return hashlib.sha1(f"{espece_id}-{photo_id}".encode()).hexdigest()[:12] + ".jpg"


def telecharger(photo, fichier):
    url = photo["url"].replace("/square.", "/medium.")
    time.sleep(0.2)
    with urllib.request.urlopen(urllib.request.Request(url, headers=ENTETES), timeout=60) as reponse:
        image = Image.open(io.BytesIO(reponse.read())).convert("RGB")
    image.thumbnail((TAILLE_MAX, TAILLE_MAX))
    image.save(fichier, "JPEG", quality=82, optimize=True, progressive=True)


def main():
    sys.stdout.reconfigure(errors="replace")
    taxons_seulement = "--taxons" in sys.argv
    refaire = "--refaire" in sys.argv
    taxons = json.loads(FICHIER_TAXONS.read_text(encoding="utf-8")) if FICHIER_TAXONS.is_file() else {}

    especes = []
    for fichier, groupe, champ in SOURCES:
        especes += [(e, groupe, champ) for e in lire_donnees(fichier)]

    # 1. Espèces iNaturalist
    for espece, groupe, champ in especes:
        if espece["id"] in taxons:
            continue
        fiche = chercher_taxon(espece, groupe, champ)
        if fiche is None:
            print(f"  introuvable sur iNaturalist : {espece['nom']}")
            continue
        taxons[espece["id"]] = fiche
        if fiche["a_verifier"]:
            print(f"  à vérifier : {espece['nom']} -> {fiche['nom_inat']} ({fiche['nom_fr_inat']})")
        FICHIER_TAXONS.write_text(json.dumps(taxons, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(taxons)} espèces notées dans {FICHIER_TAXONS.name}")
    if taxons_seulement:
        return

    # 2 et 3. Photos
    DOSSIER_MEDIA.mkdir(parents=True, exist_ok=True)
    anciennes = {e["id"]: e for e in lire_donnees(FICHIER_DONNEES)}
    resultat = []
    for espece, _, _ in especes:
        fiche = taxons.get(espece["id"])
        if not fiche:
            continue
        ancienne = anciennes.get(espece["id"])
        exclues = {str(p) for p in fiche.get("photos_exclues", [])}
        if (
            not refaire
            and ancienne
            and ancienne.get("taxon") == fiche["taxon"]
            and len(ancienne["photos"]) == NB_PHOTOS
            and not any(p["lien"].rsplit("/", 1)[1] in exclues for p in ancienne["photos"])
            and all((RACINE / p["image"]).is_file() for p in ancienne["photos"])
        ):
            resultat.append(ancienne)
            continue
        print(f"  {espece['nom']}")
        photos = []
        for photo in choisir_photos(fiche):
            fichier = DOSSIER_MEDIA / nom_fichier(espece["id"], photo["id"])
            telecharger(photo, fichier)
            photos.append(
                {
                    "image": f"media/photos/{fichier.name}",
                    "auteur": photo["auteur"],
                    "licence": nom_licence(photo["licence"]),
                    "lien": f"https://www.inaturalist.org/photos/{photo['id']}",
                }
            )
        if len(photos) < NB_PHOTOS:
            print(f"    seulement {len(photos)} photo(s) trouvée(s)")
        resultat.append({"id": espece["id"], "taxon": fiche["taxon"], "photos": photos})
        # Écrit au fur et à mesure : une interruption ne fait pas tout perdre.
        ecrire_donnees(FICHIER_DONNEES, CLE_DONNEES, resultat + [a for i, a in anciennes.items() if i not in {r["id"] for r in resultat}], "tools/generer-photos.py")

    attendues = {Path(p["image"]).name for e in resultat for p in e["photos"]}
    for fichier in DOSSIER_MEDIA.glob("*.jpg"):
        if fichier.name not in attendues:
            fichier.unlink()
    resultat.sort(key=lambda e: e["id"])
    ecrire_donnees(FICHIER_DONNEES, CLE_DONNEES, resultat, "tools/generer-photos.py")
    print(f"{sum(len(e['photos']) for e in resultat)} photos pour {len(resultat)} espèces dans {FICHIER_DONNEES.relative_to(RACINE)}")


if __name__ == "__main__":
    main()
