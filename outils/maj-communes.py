"""Met à jour donnees/communes-belges.json et donnees/communes-luxembourg.json : noms, codes postaux, position et habitants.
À relancer seulement si des communes fusionnent.
Usage : python outils/maj-communes.py        les deux pays
        python outils/maj-communes.py LU     un seul
Sources : GeoNames (codes postaux, licence CC BY 4.0) et OpenStreetMap (noms et habitants, licence ODbL)."""
import io, json, math, pathlib, re, sys, unicodedata, urllib.parse, urllib.request, zipfile

UA = {"User-Agent": "carte-halal-locale/1.0"}
OUT = pathlib.Path(__file__).resolve().parent.parent / "donnees"
QUERY = """[out:json][timeout:90];area["ISO3166-1"="%s"][admin_level=2]->.b;
node(area.b)["place"~"^(city|town|village|municipality|suburb|borough)$"]["name"];out tags center;"""


def read(url, data=None):
    return urllib.request.urlopen(urllib.request.Request(url, data, UA), timeout=110).read()


def key(name):
    plain = unicodedata.normalize("NFD", name.lower())
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in plain if unicodedata.category(c) != "Mn")).strip()


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * math.cos(math.radians(a[0])))


def places_of(country):
    """Lieux d'OpenStreetMap, rangés par nom."""
    by_name = {}
    for e in json.loads(read("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": QUERY % country}).encode()))["elements"]:
        t = e["tags"]
        names = [t[k] for k in ("name:fr", "name", "name:nl", "name:lb", "name:de", "name:en") if t.get(k)]
        # Beaucoup de villes n'ont pas leur population : un ordre de grandeur suffit pour les classer devant les villages.
        people = re.sub(r"\D", "", t.get("population", "")) or {"city": 50000, "town": 12000}.get(t["place"], 0)
        place = {"names": list(dict.fromkeys(names)), "at": (e["lat"], e["lon"]), "people": int(people), "kind": t["place"]}
        for n in {key(n) for n in names}:
            by_name.setdefault(n, []).append(place)
    return by_name


def codes_of(country):
    """Codes postaux de GeoNames : code, commune, position."""
    lines = zipfile.ZipFile(io.BytesIO(read(f"https://download.geonames.org/export/zip/{country}.zip"))).read(f"{country}.txt").decode("utf-8").splitlines()
    return [(f[1], f[2], (float(f[9]), float(f[10]))) for f in (line.split("\t") for line in lines)]


def nearest(by_name, name, at):
    near = sorted((p for p in by_name.get(key(name), []) if km(p["at"], at) < 8), key=lambda p: (-p["people"], km(p["at"], at)))
    return near[0] if near else {"names": [name], "at": at, "people": 0}


def others(names):
    return [n for n in names[1:] if key(n) != key(names[0])]


def save(file, items, people):
    (OUT / file).write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in items) + "\n]\n", encoding="utf-8")
    print(file, len(items), "lieux,", sum(1 for r in items if r[people]), "avec leur population")


def belgium():
    by_name, rows = places_of("BE"), {}
    for code, name, at in codes_of("BE"):
        if 1000 <= int(code) <= 1210:
            continue  # Bruxelles est décrite à la main dans belgique.mjs
        p = nearest(by_name, name, at)
        rows[(code, p["names"][0])] = [code, p["names"][0], others(p["names"]), round(p["at"][0], 4), round(p["at"][1], 4), p["people"]]
    # la plus peuplée d'abord : elle donne son nom au code postal
    save("communes-belges.json", sorted(rows.values(), key=lambda r: (-r[5], r[0])), 5)


def luxembourg():
    # Là-bas, un code postal désigne une rue : chaque localité en a des dizaines, écrits ici à la suite.
    by_name, codes, spots = places_of("LU"), {}, {}
    for code, name, at in codes_of("LU"):
        codes.setdefault(name, set()).add(code.removeprefix("L-"))
        spots.setdefault(name, []).append(at)
    rows, seen = [], set()
    for name, found in codes.items():
        at = tuple(sum(c) / len(spots[name]) for c in zip(*spots[name]))
        p = nearest(by_name, name, at)
        names = [name, *(n for n in p["names"] if key(n) != key(name))]
        seen.add(key(name))
        rows.append([name, names[1:], round(p["at"][0], 4), round(p["at"][1], 4), p["people"], " ".join(sorted(found))])
    # Les quartiers connus par leur nom, comme Bonnevoie ou le Kirchberg
    for n, places in by_name.items():
        for p in places:
            if p["kind"] == "suburb" and key(p["names"][0]) == n and n not in seen | {"gare", "ville haute"}:
                rows.append([p["names"][0], others(p["names"]), round(p["at"][0], 4), round(p["at"][1], 4), p["people"] or 2000, ""])
    save("communes-luxembourg.json", sorted(rows, key=lambda r: (-r[4], r[0])), 4)


for country, job in {"BE": belgium, "LU": luxembourg}.items():
    if country in sys.argv[1:] or not sys.argv[1:]:
        job()
