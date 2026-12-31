"""Met à jour donnees/communes-belges.json : nom, autres noms, code postal, position et habitants.
À relancer seulement si des communes fusionnent.
Usage : python outils/maj-communes.py
Sources : GeoNames (codes postaux, licence CC BY 4.0) et OpenStreetMap (noms et habitants, licence ODbL)."""
import io, json, math, pathlib, re, unicodedata, urllib.parse, urllib.request, zipfile

UA = {"User-Agent": "carte-halal-locale/1.0"}
OUT = pathlib.Path(__file__).resolve().parent.parent / "donnees" / "communes-belges.json"
QUERY = """[out:json][timeout:90];area["ISO3166-1"="BE"][admin_level=2]->.b;
node(area.b)["place"~"^(city|town|village|municipality|suburb|borough)$"]["name"];out tags center;"""


def read(url, data=None):
    return urllib.request.urlopen(urllib.request.Request(url, data, UA), timeout=110).read()


def key(name):
    plain = unicodedata.normalize("NFD", name.lower())
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in plain if unicodedata.category(c) != "Mn")).strip()


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * math.cos(math.radians(a[0])))


by_name = {}
for e in json.loads(read("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": QUERY}).encode()))["elements"]:
    t = e["tags"]
    names = [t[k] for k in ("name:fr", "name", "name:nl", "name:de", "name:en") if t.get(k)]
    # Beaucoup de villes n'ont pas leur population : un ordre de grandeur suffit pour les classer devant les villages.
    people = re.sub(r"\D", "", t.get("population", "")) or {"city": 50000, "town": 12000}.get(t["place"], 0)
    place = {"names": list(dict.fromkeys(names)), "at": (e["lat"], e["lon"]), "people": int(people)}
    for n in {key(n) for n in names}:
        by_name.setdefault(n, []).append(place)

rows = {}
lines = zipfile.ZipFile(io.BytesIO(read("https://download.geonames.org/export/zip/BE.zip"))).read("BE.txt").decode("utf-8").splitlines()
for line in lines:
    f = line.split("\t")
    code, name, at = f[1], f[2], (float(f[9]), float(f[10]))
    if 1000 <= int(code) <= 1210:
        continue  # Bruxelles est décrite à la main dans belgique.mjs
    near = sorted((p for p in by_name.get(key(name), []) if km(p["at"], at) < 8), key=lambda p: (-p["people"], km(p["at"], at)))
    p = near[0] if near else {"names": [name], "at": at, "people": 0}
    label, *others = p["names"]
    rows[(code, label)] = [code, label, [o for o in others if key(o) != key(label)], round(p["at"][0], 4), round(p["at"][1], 4), p["people"]]
items = sorted(rows.values(), key=lambda r: (-r[5], r[0]))  # la plus peuplée d'abord : elle donne son nom au code postal
OUT.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in items) + "\n]\n", encoding="utf-8")
print(len(items), "lieux,", sum(1 for r in items if r[5]), "avec leur population")
