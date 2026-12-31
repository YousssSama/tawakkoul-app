"""Met à jour donnees/overture-halal.json : restos classés halal dans Overture Maps (licence ouverte CDLA/Apache).
Usage : pip install duckdb pytz   puis   python outils/maj-overture.py 2026-12-16.0
        ajouter --bruxelles pour ne relire que Bruxelles
Versions disponibles : https://docs.overturemaps.org/release/latest/"""
import json, pathlib, sys
from concurrent.futures import ThreadPoolExecutor

import duckdb

args = [a for a in sys.argv[1:] if a != "--bruxelles"]
only_brussels = "--bruxelles" in sys.argv
release = args[0] if args else "2026-12-16.0"
out = pathlib.Path(__file__).resolve().parent.parent / "donnees" / "overture-halal.json"
# Une requête simple par zone : le moteur ne lit alors que les morceaux de fichier utiles.
# La France est coupée en quatre, puis La Réunion, Mayotte et les Antilles.
ZONES = [(-5.3, 46.2, 2.2, 51.2), (2.2, 46.2, 9.7, 51.2), (-5.3, 41.2, 2.2, 46.2), (2.2, 41.2, 9.7, 46.2),
         (55.1, -21.5, 55.95, -20.8), (44.9, -13.1, 45.4, -12.5), (-61.9, 14.3, -60.7, 16.6)]
BRUSSELS = (4.243, 50.763, 4.483, 50.914)  # la même zone que dans bruxelles.mjs


def load(zone):
    west, south, east, north = zone
    countries = "'BE'" if zone == BRUSSELS else "'FR', 'RE', 'YT', 'GP', 'MQ'"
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
    return rows


with ThreadPoolExecutor(4) as pool:
    rows = [r for part in pool.map(load, [BRUSSELS] if only_brussels else [*ZONES, BRUSSELS]) for r in part]
keys = ["id", "name", "address", "zip", "city", "lat", "lng", "phone", "site", "confidence", "type", "updated"]
items = [dict(zip(keys, r)) for r in rows]
for i in items:
    i["updated"] = (i["updated"] or "")[:10]
    i["lat"], i["lng"], i["confidence"] = round(i["lat"], 6), round(i["lng"], 6), round(i["confidence"] or 0, 2)
if only_brussels:  # on garde la France telle quelle
    new = {i["id"] for i in items}
    items = [i for i in json.loads(out.read_text(encoding="utf-8"))["items"] if i["id"] not in new
             and not (BRUSSELS[0] <= i["lng"] <= BRUSSELS[2] and BRUSSELS[1] <= i["lat"] <= BRUSSELS[3])] + items
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps({"release": release, "items": items}, ensure_ascii=False), encoding="utf-8")
print(len(items), "restos enregistrés dans", out)
