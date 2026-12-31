"""Met à jour donnees/overture-halal.json : restos classés halal dans Overture Maps (licence ouverte CDLA/Apache).
Usage : pip install duckdb pytz   puis   python outils/maj-overture.py 2026-12-16.0
        ajouter --pays=BE ou --pays=LU pour ne relire que la Belgique ou le Luxembourg
Versions disponibles : https://docs.overturemaps.org/release/latest/"""
import json, pathlib, sys
from concurrent.futures import ThreadPoolExecutor

import duckdb

args = [a for a in sys.argv[1:] if not a.startswith("--")]
only = next((a[7:] for a in sys.argv if a.startswith("--pays=")), None)
release = args[0] if args else "2026-12-16.0"
out = pathlib.Path(__file__).resolve().parent.parent / "donnees" / "overture-halal.json"
# Une requête simple par zone : le moteur ne lit alors que les morceaux de fichier utiles.
# La France est coupée en quatre, puis La Réunion, Mayotte et les Antilles.
ZONES = [(-5.3, 46.2, 2.2, 51.2), (2.2, 46.2, 9.7, 51.2), (-5.3, 41.2, 2.2, 46.2), (2.2, 41.2, 9.7, 46.2),
         (55.1, -21.5, 55.95, -20.8), (44.9, -13.1, 45.4, -12.5), (-61.9, 14.3, -60.7, 16.6)]
ABROAD = {"BE": (2.54, 49.49, 6.41, 51.51), "LU": (5.73, 49.44, 6.54, 50.19)}  # déborde sur les voisins : le pays de la fiche fait le tri

# Rangés à tort parmi les restos : une marque de petits pots pour bébé
WRONG = {"37bdf7f7-7813-4032-94e8-4d4a5e49d6be"}


def load(job):
    zone, country = job
    west, south, east, north = zone
    countries = f"'{country}'" if country else "'FR', 'RE', 'YT', 'GP', 'MQ'"
    db = duckdb.connect()
    db.execute("install httpfs; load httpfs; set s3_region='us-west-2'; set threads=8")
    rows = db.execute(f"""
      select id, names.primary, addresses[1].freeform, addresses[1].postcode, addresses[1].locality,
             bbox.ymin, bbox.xmin, phones[1], websites[1], confidence, taxonomy.primary,
             list_max(list_transform(sources, lambda s: s.update_time))
      from read_parquet('s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*')
      where bbox.xmin >= {west} and bbox.xmin < {east} and bbox.ymin >= {south} and bbox.ymin < {north}
        and addresses[1].country in ({countries})
        and coalesce(operating_status, 'open') not like '%closed%'
        and names.primary is not null
        and (taxonomy.primary = 'halal_restaurant'
             or list_contains(taxonomy.alternates, 'halal_restaurant')
             or (names.primary ilike '%halal%' and list_contains(taxonomy.hierarchy, 'food_and_drink')))
    """).fetchall()
    print(zone, len(rows), "restos", flush=True)
    return [(*r, country) for r in rows if r[0] not in WRONG]


jobs = [(ABROAD[only], only)] if only else [*((z, None) for z in ZONES), *((z, c) for c, z in ABROAD.items())]
with ThreadPoolExecutor(4) as pool:
    rows = [r for part in pool.map(load, jobs) for r in part]
keys = ["id", "name", "address", "zip", "city", "lat", "lng", "phone", "site", "confidence", "type", "updated", "country"]
items = [dict(zip(keys, r)) for r in rows]
for i in items:
    i["updated"] = (i["updated"] or "")[:10]
    if not i["country"]:
        del i["country"]
    i["lat"], i["lng"], i["confidence"] = round(i["lat"], 6), round(i["lng"], 6), round(i["confidence"] or 0, 2)
if only:  # on garde les autres pays tels quels
    items = [i for i in json.loads(out.read_text(encoding="utf-8"))["items"] if i.get("country") != only] + items
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps({"release": release, "items": items}, ensure_ascii=False), encoding="utf-8")
print(len(items), "restos enregistrés dans", out)
