"""Career-change coverage: for each career changer, who already made the same jump
("twins") among the 200 people of the organisers' kit, and how far away they are in the
who-knows-whom network.

Inputs (git-ignored, see data/README.md):
  data/kit_hackathon_networking/json/{respuestas,historial_laboral,relaciones}.json
  data/analysis/jumps.json  (one entry per career changer: id, from_area, target_area, ...)
Output: data/analysis/twins.json and a summary on stdout.

Run from the repo root: python -X utf8 scripts/analysis/twins.py
"""
import json
import os
from collections import defaultdict

KIT = os.path.join("data", "kit_hackathon_networking", "json")
OUT = os.path.join("data", "analysis")


def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def main():
    people = {r["id"]: r for r in load(os.path.join(KIT, "respuestas.json"))}
    hist = defaultdict(list)
    for h in load(os.path.join(KIT, "historial_laboral.json")):
        hist[h["persona_id"]].append(h)
    adj = defaultdict(dict)
    for x in load(os.path.join(KIT, "relaciones.json")):
        a, b = x["persona_a"], x["persona_b"]
        adj[a][b] = x
        adj[b][a] = x
    jumps = load(os.path.join(OUT, "jumps.json"))

    # moves[(from_area, to_area)] = people whose history contains that change of area
    moves = defaultdict(set)
    into = defaultdict(set)
    for pid, stages in hist.items():
        stages.sort(key=lambda h: h["orden"])
        for a, b in zip(stages, stages[1:]):
            if a["area"] and b["area"] and a["area"] != b["area"]:
                moves[(a["area"], b["area"])].add(pid)
                into[b["area"]].add(pid)

    def hops(src, targets):
        """Shortest distance (1 or 2) from src to any target, and the best path."""
        best = None
        for b, rel in adj[src].items():
            if b in targets:
                cand = (1, [src, b], rel["confianza_para_pedir_ayuda"])
                if best is None or cand[0] < best[0]:
                    best = cand
        if best:
            return best
        for b, rel1 in adj[src].items():
            for c in adj[b]:
                if c in targets and c != src:
                    return (2, [src, b, c], rel1["confianza_para_pedir_ayuda"])
        return None

    rows = []
    for j in jumps:
        pid, fa, ta = j["id"], j["from_area"], j["target_area"]
        if ta in ("unclear", "same area") or ta == fa:
            rows.append({"id": pid, "target_area": ta, "exact_twins": [], "into_target": [], "path": None})
            continue
        exact = sorted(moves[(fa, ta)] - {pid})
        broad = sorted(into[ta] - {pid})
        path = hops(pid, set(exact)) or hops(pid, set(broad))
        same_city = [t for t in (exact or broad) if people[t]["ciudad"] == people[pid]["ciudad"]]
        rows.append({"id": pid, "from_area": fa, "target_area": ta, "exact_twins": exact,
                     "into_target": broad, "same_city_twins": same_city,
                     "path": {"hops": path[0], "via": path[1], "first_tie_would_ask": path[2]} if path else None})

    with open(os.path.join(OUT, "twins.json"), "w", encoding="utf-8") as fh:
        json.dump(rows, fh, ensure_ascii=False, indent=1)

    n = len(rows)
    known = [r for r in rows if r.get("from_area") and r["target_area"] not in ("unclear", "same area")]
    print("career changers mapped:", n)
    print("with a cross-area target:", len(known))
    print("  with >=1 exact twin (same from->to areas) among the 200:", sum(1 for r in known if r["exact_twins"]))
    print("  with >=1 person who moved into the target area:", sum(1 for r in known if r["into_target"]))
    print("  ... of whom a twin lives in the same city:", sum(1 for r in known if r.get("same_city_twins")))
    print("  reachable through the network in 1 hop:", sum(1 for r in known if r["path"] and r["path"]["hops"] == 1))
    print("  reachable in 2 hops (via someone they know):", sum(1 for r in known if r["path"] and r["path"]["hops"] == 2))
    print("  not reachable within 2 hops:", sum(1 for r in known if r["into_target"] and not r["path"]))
    print("  first tie on the path is someone they would ask for help:",
          sum(1 for r in known if r["path"] and r["path"]["first_tie_would_ask"] == "S\u00ed"))


if __name__ == "__main__":
    main()
